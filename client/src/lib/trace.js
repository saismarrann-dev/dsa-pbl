import { useEffect, useState } from 'react';
import { request } from '../services/api.js';

/* All scheduling logic (ranking, lanes, events, prediction, multicore) runs in the C engine.
   This module only fetches engine output and turns it into words and colours. */

export const STATES = ['NEW', 'READY', 'RUNNING', 'BLOCKED', 'COMPLETED'];
export const stateLabels = {
  NEW: 'Not arrived', READY: 'Ready (waiting)', RUNNING: 'Running', SWITCH: 'Context switch (loading)',
  BLOCKED: 'Blocked on I/O', COMPLETED: 'Completed'
};
export const processColors = ['#9382fc', '#60c7e4', '#67d6a4', '#fdaf7a', '#e98ccb', '#7799fa', '#d4c767', '#bba0e8'];
export const colorFor = (processes, pid) => {
  const index = processes.findIndex(p => p.pid === pid);
  return index < 0 ? 'var(--muted)' : processColors[index % processColors.length];
};

/* Everything that changes the schedule. Time does not: the run is deterministic. */
export function workloadKey(state) {
  return JSON.stringify([state.quantum, state.switchCost, state.processes.map(p =>
    [p.pid, p.name, p.arrival, p.burst, p.priority, p.weight, p.blockAt, p.ioTime])]);
}

const cache = new Map();

/* Fetches the engine's step-by-step replay of the current workload under the live policy. */
export function useTrace(state) {
  const key = `${state.algorithm}|${workloadKey(state)}`;
  const [result, setResult] = useState(() => cache.get(key) ?? null);
  const current = result?.key === key ? result : cache.get(key) ?? null;

  useEffect(() => {
    if (cache.has(key)) { setResult(cache.get(key)); return; }
    if (!state.total) { setResult({ key, trace: null }); return; }
    const abort = new AbortController();
    request('/simulation/trace', 'GET', undefined, abort.signal)
      .then(trace => {
        const entry = { key, trace };
        if (cache.size > 12) cache.clear();
        cache.set(key, entry);
        setResult(entry);
      })
      .catch(error => { if (!abort.signal.aborted) setResult({ key, error: error.message }); });
    return () => abort.abort();
  }, [key, state.total]);

  const trace = current?.trace ?? null;
  return { trace, error: current?.error ?? '', loading: !current, index: trace ? stepIndex(trace, state.simulationTime) : 0 };
}

/* Index of the latest recorded step at or before simulated time `time`. */
export function stepIndex(trace, time) {
  let index = 0;
  while (index + 1 < trace.steps.length && trace.steps[index + 1].t <= time) index++;
  return index;
}

/* Engine lane spans, cut off at the current time unless the projected future is wanted. */
export function lanesUntil(trace, time) {
  return trace.lanes.map(lane => ({
    pid: lane.pid,
    spans: lane.spans.filter(s => s.start < time).map(s => ({ ...s, end: Math.min(s.end, time) }))
  }));
}

const policyRules = {
  FCFS: { key: 'ready-queue position', short: 'front of the FIFO queue', tie: 'workload order for simultaneous arrivals' },
  RR: { key: 'ring position', short: 'front of the ring', tie: 'workload order for simultaneous arrivals' },
  SJF: { key: 'remaining CPU burst', short: 'shortest remaining burst', tie: 'earlier ready entry' },
  CFS: { key: 'virtual runtime', short: 'lowest virtual runtime', tie: 'lower PID' },
  PRIORITY: { key: 'effective priority', short: 'lowest effective priority number', tie: 'earlier ready entry' },
  MLFQ: { key: 'queue level', short: 'highest non-empty queue', tie: 'FIFO order within the level' }
};
export const ruleFor = algorithm => policyRules[algorithm];

/* Words for one engine ranking entry. */
export function rankLabel(algorithm, entry, index) {
  switch (algorithm) {
    case 'SJF': return `${entry.remaining} unit${entry.remaining === 1 ? '' : 's'} left`;
    case 'CFS': return `vruntime ${entry.vruntime.toFixed(2)}`;
    case 'PRIORITY': return entry.key === entry.priority ? `priority ${entry.key}` : `priority ${entry.key} (base ${entry.priority}, aged ${entry.priority - entry.key})`;
    case 'MLFQ': return `level ${entry.level}, position ${entry.tie + 1}`;
    default: return index === 0 ? 'at the front' : `position ${index + 1}`;
  }
}

const names = processes => new Map(processes.map(p => [p.pid, p]));

/* Turns one engine event into a sentence. */
export function describe(event, trace, processes) {
  const meta = names(processes);
  const name = pid => `P${pid}${meta.get(pid) ? ` (${meta.get(pid).name})` : ''}`;
  const rule = policyRules[trace.algorithm];
  switch (event.kind) {
    case 'ARRIVE': return `${name(event.pid)} arrives and is admitted to the ready set${trace.algorithm === 'MLFQ' ? ' at the top queue' : ''}.`;
    case 'WAKE': return `${name(event.pid)} finishes its I/O; the interrupt moves it back to the ready set.`;
    case 'IDLE': return `CPU idle from t=${event.t} to t=${event.until}: nothing is ready, so the clock jumps to the next arrival or wake-up.`;
    case 'SWITCH': return `Context switch P${event.from} → P${event.pid}: the kernel saves P${event.from}'s registers in its PCB and restores P${event.pid}'s` +
      (event.cost ? `, costing ${event.cost} unit${event.cost === 1 ? '' : 's'} of CPU time that runs no process.` : '.');
    case 'BLOCK': return `${name(event.pid)} issues an I/O request and blocks until t=${event.until}. The CPU is free for others.`;
    case 'COMPLETE': return `${name(event.pid)} exits. Turnaround = ${event.t} − ${meta.get(event.pid)?.arrival ?? 0} = ${event.turnaround}.`;
    case 'BOOST': return 'Priority boost: every process moves back to the top MLFQ queue, so demoted work cannot starve.';
    case 'PREEMPT': {
      const left = `${event.remaining} unit${event.remaining === 1 ? '' : 's'} left`;
      if (event.cause === 'DEMOTED') return `${name(event.pid)} used its whole time slice, so MLFQ treats it as CPU-bound and demotes it to level ${event.level} (${left}).`;
      if (event.cause === 'HIGHER_LEVEL') return `${name(event.pid)} is preempted because a process is waiting in a higher MLFQ queue; it keeps level ${event.level} (${left}).`;
      return `${name(event.pid)} used its ${trace.quantum}-unit time slice and is preempted back to the ready set (${left}).`;
    }
    case 'DISPATCH': {
      const ranked = event.ranked;
      const chosen = ranked[0];
      if (ranked.length < 2) return `Dispatch ${name(event.pid)}, because it is the only ready process.`;
      const tied = ranked.filter(r => r.tied), beaten = ranked.slice(1).filter(r => !r.tied);
      const list = rows => rows.slice(0, 3).map(r => `P${r.pid} ${rankLabel(trace.algorithm, r, ranked.indexOf(r))}`).join(', ') + (rows.length > 3 ? ', …' : '');
      return `Dispatch ${name(event.pid)}, because ${rule.short}: ${rankLabel(trace.algorithm, chosen, 0)}` +
        (beaten.length ? ` beats ${list(beaten)}` : '') +
        (tied.length ? `${beaten.length ? ';' : ','} it ties with ${tied.map(r => `P${r.pid}`).join(', ')} and wins on ${rule.tie}` : '') + '.';
    }
    default: return event.kind;
  }
}

/* Lifecycle edges each event moves a process along. */
export const eventEdges = { ARRIVE: 'admit', DISPATCH: 'dispatch', PREEMPT: 'preempt', BLOCK: 'block', WAKE: 'wake', COMPLETE: 'exit' };
