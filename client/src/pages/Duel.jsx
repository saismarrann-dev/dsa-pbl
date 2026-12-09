import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Intro } from './Dashboard.jsx';
import Icon from '../components/Icon.jsx';
import { request } from '../services/api.js';
import { colorFor, lanesUntil, ruleFor, stepIndex, workloadKey } from '../lib/trace.js';

/* Two policies race on the same workload. Every state shown comes from the C engine's
   step-by-step trace of that policy; this page only plays the two traces on one clock. */
const policies = [
  ['FCFS', 'First come, first served'], ['SJF', 'Shortest job first'], ['RR', 'Round Robin'],
  ['CFS', 'Fair scheduler (CFS)'], ['PRIORITY', 'Priority with aging'], ['MLFQ', 'Multilevel feedback']
];
const policyName = Object.fromEntries(policies);
const speeds = [[1, 2], [2, 4], [4, 8]]; /* label ×, time units per second */

function usePolicyTrace(state, algorithm) {
  const key = `${algorithm}|${workloadKey(state)}`;
  const [result, setResult] = useState(null);
  useEffect(() => {
    const abort = new AbortController();
    request(`/simulation/trace?algorithm=${algorithm}`, 'GET', undefined, abort.signal)
      .then(trace => setResult({ key, trace }))
      .catch(error => { if (!abort.signal.aborted) setResult({ key, error: error.message }); });
    return () => abort.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return result?.key === key ? result : null;
}

/* Total time processes have spent READY up to time t: the lanes' ready time is exactly waiting time. */
function waitedUntil(trace, t) {
  return lanesUntil(trace, t).reduce((sum, lane) =>
    sum + lane.spans.filter(s => s.state === 'READY').reduce((a, s) => a + s.end - s.start, 0), 0);
}

function Chip({ pid, processes, small }) {
  const p = processes.find(x => x.pid === pid);
  return <motion.span layout className={`duel-chip${small ? ' small' : ''}`}
    initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}
    transition={{ type: 'spring', stiffness: 500, damping: 34 }}
    style={{ background: colorFor(processes, pid) }} title={p?.name}>P{pid}</motion.span>;
}

const stateNames = ['NEW', 'READY', 'RUNNING', 'BLOCKED', 'COMPLETED'];

/* The engine lane state each process is in during the time unit containing t. */
function laneStateAt(lane, t) {
  const span = lane.spans.find(s => s.start <= t && t < s.end) ?? lane.spans.at(-1);
  return span?.state ?? 'NEW';
}

function Side({ trace, t, end, processes, winner }) {
  /* The step snapshot at the start of this unit gives remaining work and the engine's ready ranking. */
  const step = trace.steps[stepIndex(trace, Math.floor(t))];
  /* Once this policy's own run is over, its final snapshot is the truth (a process finishing at the last instant has no completed span). */
  const over = t >= trace.steps.at(-1).t;
  const rows = trace.pids.map((pid, i) => ({ pid, state: over ? stateNames[step.p[i][0]] : laneStateAt(trace.lanes[i], t),
    remaining: step.p[i][1], rank: step.p[i][5] }));
  const running = rows.find(r => r.state === 'RUNNING' || r.state === 'SWITCH');
  const ready = rows.filter(r => r.state === 'READY').sort((a, b) => (a.rank < 0 ? 99 : a.rank) - (b.rank < 0 ? 99 : b.rank));
  const blocked = rows.filter(r => r.state === 'BLOCKED');
  const done = rows.filter(r => r.state === 'COMPLETED');
  const runningProcess = running && processes.find(p => p.pid === running.pid);
  const lanes = lanesUntil(trace, t);
  const segments = lanes.flatMap(l => l.spans.filter(s => s.state === 'RUNNING').map(s => ({ ...s, pid: l.pid })));
  const waited = waitedUntil(trace, t);
  const rule = ruleFor(trace.algorithm);

  return <article className={`panel duel-side${winner ? ' winner' : ''}`} aria-label={policyName[trace.algorithm]}>
    <header className="duel-side-head">
      <h2>{policyName[trace.algorithm]}</h2>
      <p>Picks the {rule.short}.</p>
    </header>

    <div className="duel-cpu" style={{ '--chip': running ? colorFor(processes, running.pid) : 'transparent' }}>
      <span className="duel-cpu-label">CPU</span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={running?.pid ?? 'idle'} className="duel-cpu-body"
          initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -18, opacity: 0 }} transition={{ duration: 0.22 }}>
          {running ? <><strong>P{running.pid}</strong><small>{running.state === 'SWITCH' ? 'context switch: loading' : `${runningProcess?.name} · ${running.remaining} left`}</small></>
            : <><strong className="idle">{done.length === rows.length ? 'Done' : 'Idle'}</strong><small>{done.length === rows.length ? 'every process finished' : 'nothing ready to run'}</small></>}
        </motion.div>
      </AnimatePresence>
    </div>

    <div className="duel-queues">
      <div><span className="duel-queue-label">Ready, next first</span>
        <div className="duel-chips"><AnimatePresence initial={false}>{ready.map(r => <Chip key={r.pid} pid={r.pid} processes={processes} />)}</AnimatePresence>
          {!ready.length && <span className="duel-empty">empty</span>}</div></div>
      <div><span className="duel-queue-label">Blocked on I/O</span>
        <div className="duel-chips"><AnimatePresence initial={false}>{blocked.map(r => <Chip key={r.pid} pid={r.pid} processes={processes} small />)}</AnimatePresence>
          {!blocked.length && <span className="duel-empty">none</span>}</div></div>
      <div><span className="duel-queue-label">Finished</span>
        <div className="duel-chips"><AnimatePresence initial={false}>{done.map(r => <Chip key={r.pid} pid={r.pid} processes={processes} small />)}</AnimatePresence>
          {!done.length && <span className="duel-empty">none yet</span>}</div></div>
    </div>

    <div className="duel-gantt" aria-hidden="true">
      {segments.map((s, i) => <span key={i} style={{ left: `${s.start / end * 100}%`, width: `${(s.end - s.start) / end * 100}%`, background: colorFor(processes, s.pid) }} />)}
      <i style={{ left: `${Math.min(t, end) / end * 100}%` }} />
    </div>

    <dl className="duel-stats">
      <div><dt>Waited so far</dt><dd>{waited.toFixed(0)}</dd></div>
      <div><dt>Finished</dt><dd>{done.length}/{rows.length}</dd></div>
      <div><dt>Context switches</dt><dd>{step.switches}</dd></div>
    </dl>
  </article>;
}

export default function Duel({ state }) {
  const [left, setLeft] = useState('FCFS');
  const [right, setRight] = useState('SJF');
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const a = usePolicyTrace(state, left);
  const b = usePolicyTrace(state, right);
  const ready = a?.trace && b?.trace;
  const end = ready ? Math.max(a.trace.steps.at(-1).t, b.trace.steps.at(-1).t, 1) : 1;
  const frame = useRef(0);

  /* A new matchup or workload starts from the beginning. */
  const matchKey = `${left}|${right}|${workloadKey(state)}`;
  useEffect(() => { setT(0); setPlaying(false); }, [matchKey]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const unitsPerSecond = speeds.find(s => s[0] === speed)[1];
    const tick = now => {
      const dt = (now - last) / 1000;
      last = now;
      setT(current => {
        const next = Math.min(end, current + dt * unitsPerSecond);
        if (next >= end) setPlaying(false);
        return next;
      });
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [playing, speed, end]);

  const result = useMemo(() => {
    if (!ready) return null;
    const n = Math.max(1, a.trace.pids.length);
    return { left: waitedUntil(a.trace, end) / n, right: waitedUntil(b.trace, end) / n };
  }, [ready, a, b, end]);

  const waitedLeft = ready ? waitedUntil(a.trace, t) : 0;
  const waitedRight = ready ? waitedUntil(b.trace, t) : 0;
  const finished = t >= end;
  /* The marker leans toward the side that has kept processes waiting less. */
  const lead = waitedLeft === waitedRight ? 0.5 : waitedLeft / (waitedLeft + waitedRight);
  const leader = waitedLeft < waitedRight ? left : waitedRight < waitedLeft ? right : null;
  const winner = finished && result ? (result.left < result.right ? left : result.right < result.left ? right : null) : null;

  if (!state.total) return <>
    <Intro title="Scheduler duel" description="Two policies, the same jobs, one clock." />
    <p className="panel empty tall-empty">Add a process or load a workload preset first.</p>
  </>;

  return <>
    <Intro title="Scheduler duel" description="Two policies, the same jobs, one clock. Watch who each one runs, who waits, and who finishes first. Lower total waiting wins." />

    <section className="panel toolbar duel-controls" aria-label="Duel settings">
      <label>Left<select value={left} onChange={e => setLeft(e.target.value)}>
        {policies.map(([id, name]) => <option key={id} value={id} disabled={id === right}>{name}</option>)}</select></label>
      <span className="duel-vs" aria-hidden="true">vs</span>
      <label>Right<select value={right} onChange={e => setRight(e.target.value)}>
        {policies.map(([id, name]) => <option key={id} value={id} disabled={id === left}>{name}</option>)}</select></label>
      <div className="duel-play">
        <button type="button" className="button primary" disabled={!ready} onClick={() => { if (finished) setT(0); setPlaying(p => !p); }}>
          <Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : finished ? 'Play again' : t > 0 ? 'Resume' : 'Start the duel'}</button>
        <button type="button" className="button" disabled={!ready || t === 0} onClick={() => { setPlaying(false); setT(0); }}><Icon name="reset" />Restart</button>
        <div className="segmented" role="group" aria-label="Playback speed">
          {speeds.map(([s]) => <button type="button" key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>)}
        </div>
      </div>
    </section>

    {a?.error || b?.error ? <p role="alert" className="error banner">{a?.error || b?.error}</p>
      : !ready ? <p className="panel loading" role="status">Tracing both policies in the C engine…</p> : <>
        <section className="panel duel-clock" aria-label="Duel clock">
          <div className="duel-time"><span>t =</span><strong>{Math.floor(t)}</strong><small>of {end}</small></div>
          <input type="range" min={0} max={end} step={0.01} value={t} aria-label="Duel time"
            onChange={e => { setPlaying(false); setT(Number(e.target.value)); }} />
          <div className="duel-tug" role="img" aria-label={leader ? `${policyName[leader]} has less waiting so far` : 'Level so far'}>
            <span className="duel-tug-name">{left}</span>
            <div className="duel-tug-bar"><motion.i animate={{ left: `${lead * 100}%` }} transition={{ type: 'spring', stiffness: 160, damping: 22 }} /></div>
            <span className="duel-tug-name">{right}</span>
          </div>
          <p className="duel-lead">{t === 0 ? 'Press start. The marker leans toward whichever policy has kept processes waiting less.'
            : leader ? <>{policyName[leader]} is ahead by <strong>{Math.abs(waitedLeft - waitedRight).toFixed(0)}</strong> units of waiting.</> : 'Dead level so far.'}</p>
        </section>

        <AnimatePresence>
          {finished && result && <motion.section className="duel-result" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            role="status">
            {winner ? <><strong>{policyName[winner]} wins.</strong> Average wait {Math.min(result.left, result.right).toFixed(1)} against {Math.max(result.left, result.right).toFixed(1)} on the same jobs.</>
              : <><strong>A draw.</strong> Both policies kept processes waiting {result.left.toFixed(1)} units on average.</>}
          </motion.section>}
        </AnimatePresence>

        <div className="duel-arena">
          <Side trace={a.trace} t={t} end={end} processes={state.processes} winner={winner === left} />
          <Side trace={b.trace} t={t} end={end} processes={state.processes} winner={winner === right} />
        </div>
      </>}
  </>;
}
