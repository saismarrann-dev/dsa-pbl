import { useEffect, useState } from 'react';
import { request } from '../services/api.js';

/* Engine state codes, in ProcessState enum order (engine/include/process.h). */
export const STATES = ['NEW', 'READY', 'RUNNING', 'BLOCKED', 'COMPLETED'];
export const stateLabels = {
  NEW: 'Not arrived', READY: 'Ready (waiting)', RUNNING: 'Running', BLOCKED: 'Blocked on I/O', COMPLETED: 'Completed'
};
export const processColors = ['#9382fc', '#60c7e4', '#67d6a4', '#fdaf7a', '#e98ccb', '#7799fa', '#d4c767', '#bba0e8'];
export const colorFor = (processes, pid) => {
  const index = processes.findIndex(p => p.pid === pid);
  return index < 0 ? 'var(--muted)' : processColors[index % processColors.length];
};

/* Everything that changes the schedule. Time does not: the run is deterministic. */
export function workloadKey(state) {
  return JSON.stringify([state.quantum, state.processes.map(p =>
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

/* Per-process state intervals. During step i the process that ran is RUNNING; every other
   process keeps the state it had at the start of the step. */
export function buildLanes(trace, limit = trace.steps.length - 1) {
  const lanes = trace.pids.map(pid => ({ pid, spans: [] }));
  for (let i = 1; i <= limit; i++) {
    const before = trace.steps[i - 1], after = trace.steps[i];
    trace.pids.forEach((pid, j) => {
      const state = after.ran === pid ? 'RUNNING' : STATES[before.p[j][0]];
      const spans = lanes[j].spans;
      const last = spans.at(-1);
      if (last && last.state === state && last.end === before.t) last.end = after.t;
      else spans.push({ state, start: before.t, end: after.t });
    });
  }
  return lanes;
}

const policyRules = {
  FCFS: { key: 'ready-entry order', short: 'earliest ready entry', tie: 'workload order for simultaneous arrivals' },
  RR: { key: 'position in the ring', short: 'front of the ring', tie: 'workload order for simultaneous arrivals' },
  SJF: { key: 'remaining CPU burst', short: 'shortest remaining burst', tie: 'earlier ready entry' },
  CFS: { key: 'virtual runtime', short: 'lowest virtual runtime', tie: 'lower PID' },
  PRIORITY: { key: 'effective priority', short: 'lowest effective priority number', tie: 'earlier ready entry' }
};
export const ruleFor = algorithm => policyRules[algorithm];

/* Ranks the ready set of one trace record exactly as the engine's ready structure orders it. */
export function rankCandidates(trace, record, processes) {
  const meta = new Map(processes.map(p => [p.pid, p]));
  const rows = trace.pids.map((pid, j) => ({ pid, row: record.p[j] })).filter(({ row }) => row[0] === 1)
    .map(({ pid, row }) => {
      const [, remaining, vruntime, effective, sequence] = row;
      const base = meta.get(pid)?.priority ?? effective;
      const value = {
        FCFS: sequence, RR: sequence, SJF: remaining, CFS: vruntime, PRIORITY: effective
      }[trace.algorithm];
      const label = {
        FCFS: null, RR: null,
        SJF: `${remaining} unit${remaining === 1 ? '' : 's'} left`,
        CFS: `vruntime ${vruntime.toFixed(2)}`,
        PRIORITY: base === effective ? `priority ${effective}` : `priority ${effective} (base ${base}, aged ${base - effective})`
      }[trace.algorithm];
      return { pid, value, sequence, label, name: meta.get(pid)?.name ?? '' };
    });
  rows.sort((a, b) => a.value - b.value || (trace.algorithm === 'CFS' ? a.pid - b.pid : a.sequence - b.sequence));
  rows.forEach((row, i) => { if (!row.label) row.label = i === 0 ? 'at the front' : `position ${i + 1}`; });
  return rows;
}

function lastRan(trace, index) {
  for (let i = index - 1; i > 0; i--) if (trace.steps[i].ran) return trace.steps[i].ran;
  return null;
}

/* Turns step `index` of the trace into textbook-style events, in the order they happen. */
export function stepEvents(trace, index, processes) {
  if (index < 1) return [];
  const before = trace.steps[index - 1], after = trace.steps[index];
  const meta = new Map(processes.map(p => [p.pid, p]));
  const name = pid => `P${pid}${meta.get(pid) ? ` (${meta.get(pid).name})` : ''}`;
  const events = [];
  if (!after.ran) {
    events.push({ t: before.t, kind: 'idle', step: index,
      text: `CPU idle from t=${before.t} to t=${after.t}: nothing is ready, so the clock jumps to the next arrival or wake-up.` });
  }
  if (after.dispatch) {
    const ranked = rankCandidates(trace, before, processes);
    const rule = policyRules[trace.algorithm];
    const chosen = ranked.find(row => row.pid === after.ran);
    const others = ranked.filter(row => row.pid !== after.ran);
    const tied = others.filter(row => row.value === chosen?.value && !['FCFS', 'RR'].includes(trace.algorithm));
    const beaten = others.filter(row => !tied.includes(row));
    const list = rows => rows.slice(0, 3).map(row => `P${row.pid} ${row.label}`).join(', ') + (rows.length > 3 ? ', …' : '');
    const why = !others.length ? 'it is the only ready process'
      : `${rule.short}: ${chosen?.label ?? ''}` +
        (beaten.length ? ` beats ${list(beaten)}` : '') +
        (tied.length ? `${beaten.length ? ';' : ','} it ties with ${tied.map(row => `P${row.pid}`).join(', ')} and wins on ${rule.tie}` : '');
    const previous = lastRan(trace, index);
    const switched = after.switches > before.switches;
    events.push({ t: before.t, kind: 'dispatch', pid: after.ran, step: index, ranked,
      text: `Dispatch ${name(after.ran)}, because ${why}.` });
    if (switched) events.push({ t: before.t, kind: 'switch', pid: after.ran, step: index,
      text: `Context switch P${previous} → P${after.ran}: the kernel saves P${previous}'s registers in its PCB and restores P${after.ran}'s.` });
  }
  trace.pids.forEach((pid, j) => {
    const from = STATES[before.p[j][0]], to = STATES[after.p[j][0]];
    const p = meta.get(pid);
    if (to === 'COMPLETED' && from !== 'COMPLETED') {
      const turnaround = after.t - (p?.arrival ?? 0);
      events.push({ t: after.t, kind: 'complete', pid, step: index,
        text: `${name(pid)} exits. Turnaround = ${after.t} − ${p?.arrival ?? 0} = ${turnaround}.` });
    } else if (to === 'BLOCKED' && from !== 'BLOCKED') {
      events.push({ t: after.t, kind: 'block', pid, step: index,
        text: `${name(pid)} issues an I/O request after ${p?.blockAt} CPU units and blocks until t=${after.t + (p?.ioTime ?? 0)}. The CPU is free for others.` });
    } else if (to === 'READY' && after.ran === pid) {
      events.push({ t: after.t, kind: 'preempt', pid, step: index,
        text: `${name(pid)} used its ${trace.quantum}-unit time slice and is preempted back to the ready set (${after.p[j][1]} unit${after.p[j][1] === 1 ? '' : 's'} left).` });
    }
  });
  trace.pids.forEach((pid, j) => {
    const from = STATES[before.p[j][0]], to = STATES[after.p[j][0]];
    if (from === 'NEW' && to === 'READY') events.push({ t: after.t, kind: 'arrive', pid, step: index,
      text: `${name(pid)} arrives and is admitted to the ready set.` });
    if (from === 'BLOCKED' && to === 'READY') events.push({ t: after.t, kind: 'wake', pid, step: index,
      text: `${name(pid)} finishes its I/O; the interrupt moves it back to the ready set.` });
  });
  return events;
}

export function initialEvents(trace, processes) {
  const ready = trace.pids.filter((_, j) => trace.steps[0].p[j][0] === 1);
  return ready.length ? [{ t: 0, kind: 'arrive', step: 0, count: ready.length,
    text: `t=0: ${ready.map(pid => `P${pid}`).join(', ')} ${ready.length === 1 ? 'is' : 'are'} admitted to the ready set.` }] : [];
}

export function allEvents(trace, processes, limit = trace.steps.length - 1) {
  const events = initialEvents(trace, processes);
  for (let i = 1; i <= limit; i++) events.push(...stepEvents(trace, i, processes));
  return events;
}

/* Lifecycle edges each event moves a process along. */
export const eventEdges = { arrive: 'admit', dispatch: 'dispatch', preempt: 'preempt', block: 'block', wake: 'wake', complete: 'exit' };
