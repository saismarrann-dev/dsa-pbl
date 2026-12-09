import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Intro } from './Dashboard.jsx';
import { request } from '../services/api.js';
import { colorFor, workloadKey } from '../lib/trace.js';
import ThreadView from '../visualizers/ThreadView.jsx';
import { useReducedMotion } from 'motion/react';
import { Fly, staggered } from '../site/kit.jsx';

const MigrationGraph = lazy(() => import('../visualizers/MigrationGraph.jsx'));

const coreColors = ['#2733ff', '#ff6a1f', '#1f8a4c', '#8a2be2'];
const eventText = {
  PLACE: e => `P${e.pid} arrives and is placed on core ${e.to}, the least-loaded run queue.`,
  WAKE: e => e.from === e.to ? `P${e.pid} wakes from I/O on core ${e.to}, keeping its warm cache (affinity).`
    : `P${e.pid} wakes from I/O; core ${e.from} is too busy, so it moves to core ${e.to}.`,
  DISPATCH: e => `Core ${e.to} dispatches P${e.pid}.`,
  PREEMPT: e => `P${e.pid}'s slice on core ${e.from} expires; it rejoins that core's queue.`,
  BLOCK: e => `P${e.pid} blocks for I/O on core ${e.from}.`,
  COMPLETE: e => `P${e.pid} finishes on core ${e.from}.`,
  MIGRATE: e => `Load balancer migrates P${e.pid} from core ${e.from} to core ${e.to} (queue lengths differed by 2 or more).`,
  STEAL: e => `Idle core ${e.to} steals P${e.pid} from core ${e.from}'s queue.`
};
const interesting = new Set(['PLACE', 'WAKE', 'MIGRATE', 'STEAL', 'COMPLETE']);

/* A move is any time a process lands on a different core than the one it left. */
const isMove = e => e.from >= 0 && e.from !== e.to && (e.kind === 'MIGRATE' || e.kind === 'STEAL' || e.kind === 'WAKE');
const moveKind = e => e.kind === 'STEAL' ? 'steal' : e.kind === 'WAKE' ? 'wake' : 'migrate';

/* The cobalt stage: core picker, balancing settings, and one glowing lane per core with arcs for every move. */
function Lanes({ run, processes, names, still }) {
  const end = Math.max(1, run.metrics.makespan);
  const step = Math.max(1, Math.ceil(end / 8));
  const ticks = [...Array.from({ length: Math.floor(end / step) + 1 }, (_, i) => i * step).filter(t => end - t >= step * 0.45 || t === 0), end];
  const moves = run.events.filter(isMove);
  return <>
    <div className="mc-board" style={{ '--mc-end': end, '--mc-step': `${step / end * 100}%` }}>
      {run.timelines.map((segments, core) => {
        const marks = run.events.filter(e => (e.kind === 'MIGRATE' || e.kind === 'STEAL' || (e.kind === 'WAKE' && e.from !== e.to)) && e.to === core);
        return <Fly as="div" className="mc-lane" key={core} still={still} offset={staggered(core, 0.04, 0.95, 0.7)}
          from={{ x: -120, z: 160, rotateY: 14, opacity: 0 }}>
          <div className="mc-lane-label"><strong><i style={{ background: coreColors[core] }} />Core {core}</strong></div>
          <div className="mc-track">
            {segments.map((s, i) => <span key={i} className="mc-seg" title={`P${s.pid}: t=${s.start}–${s.end}`}
              style={{ left: `${s.start / end * 100}%`, width: `${(s.end - s.start) / end * 100}%`, '--c': colorFor(processes, s.pid) }}>
              {s.end - s.start >= end / 26 ? s.pid : ''}</span>)}
            {marks.map((e, i) => <i key={i} className={`mc-mark ${e.kind.toLowerCase()}`} style={{ left: `${e.t / end * 100}%` }}
              title={eventText[e.kind](e)}>{e.kind === 'STEAL' ? '◆' : '▲'}</i>)}
          </div>
          <div className="mc-lane-stat"><b>{run.coreStats[core].utilization.toFixed(0)}%</b><small>busy {run.coreStats[core].busy}</small></div>
        </Fly>;
      })}
      {moves.length > 0 && <Fly as="svg" className="mc-moves" viewBox={`0 0 100 ${run.cores}`} preserveAspectRatio="none" aria-hidden="true"
        still={still} offset={staggered(run.cores, 0.04, 0.9, 0.62)} from={{ opacity: 0 }}>
        {moves.map((e, i) => {
          const x = e.t / end * 100, y1 = e.from + 0.5, y2 = e.to + 0.5, bend = 1.6 + Math.abs(e.to - e.from) * 0.8;
          return <path key={i} className={`mc-move mc-move-${moveKind(e)}`} vectorEffect="non-scaling-stroke"
            d={`M${x} ${y1} C${x + bend} ${y1}, ${x + bend} ${y2}, ${x} ${y2}`} />;
        })}
      </Fly>}
      <div className="mc-ruler" aria-hidden="true">
        {ticks.map(t => <span key={t} style={{ left: `${t / end * 100}%` }}>{t === end ? `t = ${t}` : t}</span>)}
      </div>
    </div>
    <div className="mc-stage-foot">
      <ul className="mc-chips" aria-label="Processes">
        {processes.map(p => <li key={p.pid} style={{ '--c': colorFor(processes, p.pid) }}><i />P{p.pid}<span>{names.get(p.pid)}</span></li>)}
      </ul>
      <ul className="mc-key" aria-label="Marker key">
        <li><i className="mc-key-migrate" />Balancer migration ▲</li>
        <li><i className="mc-key-steal" />Work steal ◆</li>
        <li><i className="mc-key-wake" />Woke on another core ▲</li>
      </ul>
    </div>
  </>;
}

export default function Multicore({ state }) {
  const still = useReducedMotion();
  const [cores, setCores] = useState(2);
  const [balance, setBalance] = useState(0);
  const [steal, setSteal] = useState(false);
  const [result, setResult] = useState(null);
  const [all, setAll] = useState(false);
  const [recording, setRecording] = useState(0);
  const key = JSON.stringify([workloadKey(state), cores, balance, steal]);
  /* Record again reruns the same schedule only to capture fresh thread timings. */
  const requestKey = `${key}#${recording}`;

  useEffect(() => {
    if (!state.total) return;
    const abort = new AbortController();
    request('/simulation/multicore', 'POST', { cores, balance, steal }, abort.signal)
      .then(run => setResult({ key: requestKey, run }))
      .catch(error => { if (!abort.signal.aborted) setResult({ key: requestKey, error: error.message }); });
    return () => abort.abort();
  }, [requestKey]);

  const current = result?.key === requestKey ? result : result?.key?.startsWith(`${key}#`) ? result : null;
  const run = current?.run;
  const samples = useMemo(() => run ? run.samples.map(s => ({ t: s.t, ...Object.fromEntries(s.lengths.map((n, c) => [`core${c}`, n])) })) : [], [run]);
  const names = new Map(state.processes.map(p => [p.pid, p.name]));

  const kpis = run ? [
    { title: 'Speedup', value: `${run.speedup.toFixed(2)}×`, note: `Ideal is ${run.cores}× on ${run.cores} core${run.cores > 1 ? 's' : ''}`, tone: 'lime', bar: run.speedup / run.cores },
    { title: 'Makespan', value: run.metrics.makespan, note: `One core needs ${run.baselineTime} units`, tone: 'white', bar: run.metrics.makespan / Math.max(1, run.baselineTime) },
    { title: 'Avg utilization', value: `${run.metrics.utilization.toFixed(1)}%`, note: 'Busy time ÷ (cores × makespan)', tone: 'cobalt', bar: run.metrics.utilization / 100 },
    { title: 'Avg waiting', value: run.metrics.waiting.toFixed(2), note: 'Units spent in run queues', tone: 'white' },
    { title: 'Migrations', value: run.metrics.migrations, note: `${run.metrics.steals} steals · ${run.metrics.balances} balance passes`, tone: 'orange' },
    { title: 'Load imbalance', value: run.metrics.imbalance, note: 'Busiest minus idlest core busy time', tone: 'white' }
  ] : [];

  return <>
    <Intro title="Multi-core scheduling" description="The same workload on up to four cores, each with its own Round Robin run queue. The C engine runs every core on its own POSIX thread and handles placement, cache affinity, load balancing and work stealing." />
    <section className="panel mc-stage" aria-labelledby="mc-stage-title">
      <div className="mc-stage-top">
        <div className="mc-clock">
          <h2 id="mc-stage-title" className="mc-sr">Per-core timelines</h2>
          <span className="mc-clock-t">t = {run ? run.metrics.makespan : '…'}</span>
          <span className="mc-clock-of">{run ? <>to finish everything on {run.cores} core{run.cores > 1 ? 's' : ''}{run.cores > 1 && <>, <b>{run.speedup.toFixed(2)}×</b> faster than one</>}</> : 'waiting for the engine'}</span>
        </div>
        <div className="mc-cores" role="group" aria-label="Number of cores">
          {[1, 2, 3, 4].map(n => <button type="button" key={n} aria-pressed={cores === n} aria-label={`${n} core${n > 1 ? 's' : ''}`} onClick={() => setCores(n)}>{n}</button>)}
          <span aria-hidden="true">{cores === 1 ? 'core' : 'cores'}</span>
        </div>
      </div>
      <div className="mc-settings" role="group" aria-label="Multicore settings">
        <label className="mc-select">Load balancing
          <select value={balance} onChange={e => setBalance(Number(e.target.value))}>
            <option value={0}>Off</option>
            {[2, 4, 8, 16].map(n => <option key={n} value={n}>Every {n} units</option>)}
          </select></label>
        <label className="mc-switch"><input type="checkbox" role="switch" checked={steal} onChange={e => setSteal(e.target.checked)} /><span aria-hidden="true" />Idle cores steal work</label>
        <span className="mc-slice">Slice {state.quantum} units per core{run && <> · {run.threads} pthread{run.threads === 1 ? '' : 's'} on {run.hostCpus} host CPUs</>}</span>
      </div>
      {!state.total ? <p className="mc-note">Add a process or load a workload preset first.</p>
        : current?.error ? <p role="alert" className="mc-note mc-note-error">{current.error}</p>
        : !run ? <p className="mc-note" role="status">Simulating {cores} cores in the C engine…</p>
        : <Lanes run={run} processes={state.processes} names={names} still={still} />}
    </section>
    {state.total > 0 && run && <>
      {/* The cards fly in one by one on scroll, so the row starts settled ("is-in") instead of taking the shell's whole-row reveal. */}
      <div className="mc-kpis is-in">
        {kpis.map((k, i) => <Fly as="article" key={k.title} className={`mc-kpi mc-kpi-${k.tone}`} still={still}
          offset={staggered(i % 3, 0.06)} from={{ y: 120, z: -120, rotateX: 38, rotate: i % 2 ? 3 : -3, opacity: 0 }}>
          <span className="mc-kpi-label">{k.title}</span>
          <strong>{k.value}</strong>
          {k.bar !== undefined && <span className="mc-kpi-bar" aria-hidden="true"><i style={{ width: `${Math.min(1, Math.max(0, k.bar)) * 100}%` }} /></span>}
          <small>{k.note}</small>
        </Fly>)}
      </div>
      {run.cores > 1 && <Suspense fallback={<p className="panel loading">Loading the migration graph…</p>}>
        <MigrationGraph key={key} run={run} processes={state.processes} />
      </Suspense>}
      <ThreadView run={run} busy={result?.key !== requestKey} onRerun={() => setRecording(n => n + 1)} />
      <div className="trace-charts mc-charts">
        <article className="panel comparison-card">
          <header><h3>Run-queue length per core</h3><p>Balanced queues mean no core waits idle while another has a backlog. Turn on balancing or stealing to flatten the lines.</p></header>
          <div className="chart-plot"><ResponsiveContainer width="100%" height={240}>
            <LineChart data={samples} margin={{ top: 12, right: 16, bottom: 0, left: -18 }}>
              <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="t" type="number" domain={[0, run.metrics.makespan]} stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip labelFormatter={t => `t = ${t}`} contentStyle={{ background: '#111', border: 0, borderRadius: 12, color: '#fff', fontSize: 12 }} itemStyle={{ color: '#fff' }} />
              {run.timelines.map((_, core) => <Line key={core} dataKey={`core${core}`} name={`Core ${core}`} type="stepAfter"
                stroke={coreColors[core]} strokeWidth={2.5} dot={false} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer></div>
          <div className="legend">{run.timelines.map((_, core) => <span key={core}><i style={{ background: coreColors[core] }} />Core {core}</span>)}</div>
        </article>
        <article className="panel comparison-card">
          <header><h3>Where each process ran</h3><p>Migrations trade cache warmth for balance: a moved process starts with a cold cache on its new core.</p></header>
          <div className="table-scroll"><table>
            <thead><tr><th scope="col">Process</th><th scope="col">Cores used</th><th scope="col">Migrations</th><th scope="col">Waiting</th><th scope="col">Turnaround</th></tr></thead>
            <tbody>{run.processes.map(p => <tr key={p.pid}>
              <td><span className="process-cell"><code style={{ '--c': colorFor(state.processes, p.pid) }}>P{p.pid}</code>{names.get(p.pid)}</span></td>
              <td className="numeric"><span className="mc-core-dots">{p.cores.map(c => <i key={c} style={{ background: coreColors[c] }} title={`Core ${c}`}>{c}</i>)}</span></td>
              <td className="numeric">{p.migrations}</td>
              <td className="numeric">{p.waiting}</td><td className="numeric">{p.turnaround}</td>
            </tr>)}</tbody>
          </table></div>
        </article>
      </div>
      <section className="panel event-log mc-log">
        <div className="panel-heading toolbar"><div><h2>Multicore event log</h2><p>Placement, affinity, migration and stealing decisions made by the engine.</p></div>
          <label className="mc-switch mc-switch-light"><input type="checkbox" role="switch" checked={all} onChange={e => setAll(e.target.checked)} /><span aria-hidden="true" />Include dispatches and preemptions</label></div>
        <ol className="event-list">{run.events.filter(e => all || interesting.has(e.kind)).map((e, i) =>
          <li className="event-row" key={i}><span className="event-time">t={e.t}</span>
            <span className={`event-kind smp-${e.kind.toLowerCase()}`}>{e.kind.toLowerCase()}</span>
            <div className="event-text"><p>{eventText[e.kind](e)}</p></div></li>)}</ol>
      </section>
      {run.truncated && <p className="error banner">The run exceeded the simulation limit and was cut short.</p>}
    </>}
  </>;
}
