import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Intro } from './Dashboard.jsx';
import { request } from '../services/api.js';
import { colorFor, workloadKey } from '../lib/trace.js';
import ThreadView from '../visualizers/ThreadView.jsx';

const MigrationGraph = lazy(() => import('../visualizers/MigrationGraph.jsx'));

const coreColors = ['#3f7fd6', '#d19a2a', '#4d9a72', '#b5574a'];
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

export default function Multicore({ state }) {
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

  return <>
    <Intro title="Multi-core scheduling" description="The same workload on up to four cores, each with its own Round Robin run queue. The C engine runs every core on its own POSIX thread and handles placement, cache affinity, load balancing and work stealing." />
    <section className="panel toolbar smp-controls" aria-label="Multicore settings">
      <div className="segmented" role="group" aria-label="Number of cores">
        {[1, 2, 3, 4].map(n => <button type="button" key={n} aria-pressed={cores === n} onClick={() => setCores(n)}>{n} core{n > 1 ? 's' : ''}</button>)}
      </div>
      <label>Load balancing
        <select value={balance} onChange={e => setBalance(Number(e.target.value))}>
          <option value={0}>Off</option>
          {[2, 4, 8, 16].map(n => <option key={n} value={n}>Every {n} units</option>)}
        </select></label>
      <label className="check-toggle"><input type="checkbox" checked={steal} onChange={e => setSteal(e.target.checked)} /> Idle cores steal work</label>
      <span className="smp-quantum">Slice: {state.quantum} units per core{run && <> · {run.threads} pthread{run.threads === 1 ? '' : 's'} on {run.hostCpus} host CPUs</>}</span>
    </section>
    {!state.total ? <p className="panel empty tall-empty">Add a process or load a workload preset first.</p>
      : current?.error ? <p role="alert" className="error banner">{current.error}</p>
      : !run ? <p className="panel loading" role="status">Simulating {cores} cores in the C engine…</p> : <>
        <div className="smp-kpis">
          {[['Makespan', `${run.metrics.makespan}`, `1 core: ${run.baselineTime}`],
            ['Speedup', `${run.speedup.toFixed(2)}×`, `ideal ${run.cores}×`],
            ['Avg utilization', `${run.metrics.utilization.toFixed(1)}%`, 'busy ÷ (cores × makespan)'],
            ['Avg waiting', run.metrics.waiting.toFixed(2), 'CPU units in run queues'],
            ['Migrations', run.metrics.migrations, `${run.metrics.steals} steals · ${run.metrics.balances} balance passes`],
            ['Load imbalance', run.metrics.imbalance, 'busiest − idlest core busy time']].map(([title, value, note]) =>
            <article className="panel metric" key={title}><span className="metric-label">{title}</span><strong>{value}</strong><small>{note}</small></article>)}
        </div>
        <section className="panel">
          <div className="panel-heading"><h2>Per-core timelines</h2>
            <p>Each row is one core. Markers show when work arrives on that core by migration (▲) or stealing (◆). Gaps are idle time.</p></div>
          <div className="race-rows">
            {run.timelines.map((segments, core) => {
              const end = Math.max(1, run.metrics.makespan);
              const marks = run.events.filter(e => (e.kind === 'MIGRATE' || e.kind === 'STEAL' || (e.kind === 'WAKE' && e.from !== e.to)) && e.to === core);
              return <div className="race-row" key={core}>
                <strong style={{ color: coreColors[core] }}>Core {core}</strong>
                <div className="race-track smp-track">
                  {segments.map((s, i) => <span key={i} className="race-seg" title={`P${s.pid}: t=${s.start}–${s.end}`}
                    style={{ left: `${s.start / end * 100}%`, width: `${(s.end - s.start) / end * 100}%`, background: colorFor(state.processes, s.pid) }}>
                    {s.end - s.start >= end / 26 ? s.pid : ''}</span>)}
                  {marks.map((e, i) => <i key={i} className={`smp-mark ${e.kind.toLowerCase()}`} style={{ left: `${e.t / end * 100}%` }}
                    title={eventText[e.kind](e)}>{e.kind === 'STEAL' ? '◆' : '▲'}</i>)}
                </div>
                <small>busy {run.coreStats[core].busy} · {run.coreStats[core].utilization.toFixed(0)}%</small>
              </div>;
            })}
          </div>
          <div className="legend">{state.processes.map(p => <span key={p.pid}><i style={{ background: colorFor(state.processes, p.pid) }} />P{p.pid}</span>)}</div>
        </section>
        {run.cores > 1 && <Suspense fallback={<p className="panel loading">Loading the migration graph…</p>}>
          <MigrationGraph key={key} run={run} processes={state.processes} />
        </Suspense>}
        <ThreadView run={run} busy={result?.key !== requestKey} onRerun={() => setRecording(n => n + 1)} />
        <div className="trace-charts">
          <article className="panel comparison-card">
            <header><h3>Run-queue length per core</h3><p>Balanced queues mean no core waits idle while another has a backlog. Turn on balancing or stealing to flatten the lines.</p></header>
            <div className="chart-plot"><ResponsiveContainer width="100%" height={220}>
              <LineChart data={samples} margin={{ top: 12, right: 16, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="t" type="number" domain={[0, run.metrics.makespan]} stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip labelFormatter={t => `t = ${t}`} contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)', fontSize: 12 }} />
                {run.timelines.map((_, core) => <Line key={core} dataKey={`core${core}`} name={`Core ${core}`} type="stepAfter"
                  stroke={coreColors[core]} strokeWidth={2} dot={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer></div>
          </article>
          <article className="panel comparison-card">
            <header><h3>Where each process ran</h3><p>Migrations trade cache warmth for balance: a moved process starts with a cold cache on its new core.</p></header>
            <div className="table-scroll"><table>
              <thead><tr><th scope="col">Process</th><th scope="col">Cores used</th><th scope="col">Migrations</th><th scope="col">Waiting</th><th scope="col">Turnaround</th></tr></thead>
              <tbody>{run.processes.map(p => <tr key={p.pid}>
                <td><span className="process-cell"><code>P{p.pid}</code>{names.get(p.pid)}</span></td>
                <td className="numeric">{p.cores.join(', ')}</td><td className="numeric">{p.migrations}</td>
                <td className="numeric">{p.waiting}</td><td className="numeric">{p.turnaround}</td>
              </tr>)}</tbody>
            </table></div>
          </article>
        </div>
        <section className="panel event-log">
          <div className="panel-heading toolbar"><div><h2>Multicore event log</h2><p>Placement, affinity, migration and stealing decisions made by the engine.</p></div>
            <label className="check-toggle"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Include dispatches and preemptions</label></div>
          <ol className="event-list">{run.events.filter(e => all || interesting.has(e.kind)).map((e, i) =>
            <li className="event-row" key={i}><span className="event-time">t={e.t}</span>
              <span className={`event-kind smp-${e.kind.toLowerCase()}`}>{e.kind.toLowerCase()}</span>
              <div className="event-text"><p>{eventText[e.kind](e)}</p></div></li>)}</ol>
        </section>
        {run.truncated && <p className="error banner">The run exceeded the simulation limit and was cut short.</p>}
      </>}
  </>;
}
