import { colorFor } from '../lib/trace.js';
import { formatMetric } from './ComparisonCharts.jsx';
import { policyPoster } from '../site/kit.jsx';

/* The same workload scheduled five ways, on one shared time axis. */
export default function PolicyGanttRace({ runs, processes, policyLabel }) {
  const end = Math.max(1, ...runs.map(run => run.time));
  const grid = Math.max(1, Math.ceil(end / 12));
  const ticks = [...Array(Math.floor(end / grid) + 1)].map((_, i) => i * grid);
  return <section className="panel race">
    <div className="panel-heading"><h2>Same jobs, <span>different schedules.</span></h2>
      <p>Every policy's CPU timeline on one shared axis. Look for the long early job that blocks short ones under FCFS, and the interleaving under RR and CFS.</p></div>
    <div className="race-rows">
      <div className="race-row race-ruler" aria-hidden="true"><span /><div className="race-track">{ticks.map(t =>
        <span key={t} style={{ left: `${t / end * 100}%` }}>{t}</span>)}</div><span /></div>
      {runs.map(run => {
        const avgWait = run.metrics.waiting;
        return <div className="race-row" key={run.algorithm}>
          <strong><img src={policyPoster(run.algorithm)} alt="" draggable="false" />{policyLabel(run.algorithm)}</strong>
          <div className="race-track" role="img" aria-label={`${run.algorithm} schedule: ${run.timeline.map(s => `${s.pid ? `P${s.pid}` : 'idle'} ${s.start}–${s.end}`).join(', ')}`}>
            {run.timeline.map((s, i) => <span key={i} className={`race-seg ${s.pid ? '' : 'idle'} ${s.overhead ? 'overhead' : ''}`}
              style={{ left: `${s.start / end * 100}%`, width: `${(s.end - s.start) / end * 100}%`, background: s.pid && !s.overhead ? colorFor(processes, s.pid) : undefined }}
              title={`${s.overhead ? `Switch to P${s.pid}` : s.pid ? `P${s.pid}` : 'Idle'}: t=${s.start}–${s.end}`}>{s.end - s.start >= end / 28 && s.pid && !s.overhead ? s.pid : ''}</span>)}
          </div>
          <small><b>{formatMetric(avgWait)}</b> avg wait · ends t = {run.time}</small>
        </div>;
      })}
    </div>
    <div className="legend">{processes.map(p => <span key={p.pid}><i style={{ background: colorFor(processes, p.pid) }} />P{p.pid} {p.name}</span>)}</div>
  </section>;
}
