import { useMemo, useState } from 'react';

/* Wall-clock recording of the engine's core threads. Each span is
   [kind, time unit, hardware CPU, start µs, end µs], recorded by the thread itself. */
const kinds = {
  EXECUTE: { label: 'Running its task', color: '#e3fb6c' },
  DISPATCH: { label: 'Dispatching', color: '#7c86ff' },
  TURN: { label: 'Waiting for its turn to steal', color: '#ff6a1f' },
  WAIT: { label: 'Waiting at the barrier', color: '#4a4a47' },
  BOOKKEEP: { label: 'Bookkeeping (last to arrive)', color: '#ff9bd2' }
};
const order = ['EXECUTE', 'DISPATCH', 'TURN', 'BOOKKEEP', 'WAIT'];
/* Drawing order: long waits underneath, the short moments that matter on top, with a minimum width so they stay visible. */
const layer = { WAIT: 0, BOOKKEEP: 1, TURN: 2, DISPATCH: 3, EXECUTE: 4 };

const us = value => value >= 1000 ? `${(value / 1000).toFixed(2)} ms` : `${value.toFixed(1)} µs`;
const pct = (part, whole) => whole ? `${(100 * part / whole).toFixed(part / whole < 0.01 ? 2 : 1)}%` : '0%';

export default function ThreadView({ run, onRerun, busy }) {
  const trace = run.threadTrace;
  const threads = useMemo(() => (trace?.threads ?? []).map(spans => spans.map(([k, unit, cpu, start, end]) =>
    ({ kind: trace.kinds[k], unit, cpu, start, end }))), [trace]);
  const lastUnit = Math.max(0, ...threads.flat().map(s => s.unit));
  const [units, setUnits] = useState(4);
  const shown = Math.min(units, lastUnit + 1);

  const totals = useMemo(() => threads.map(spans => {
    const sum = Object.fromEntries(order.map(k => [k, 0]));
    for (const s of spans) sum[s.kind] += s.end - s.start;
    return { sum, all: Object.values(sum).reduce((a, b) => a + b, 0), cpus: [...new Set(spans.map(s => s.cpu).filter(c => c >= 0))] };
  }), [threads]);

  if (!run.threads || !threads.length) return null;

  const visible = threads.map(spans => spans.filter(s => s.unit < shown));
  const flat = visible.flat();
  const from = Math.min(...flat.map(s => s.start));
  const to = Math.max(...flat.map(s => s.end));
  const span = Math.max(to - from, 0.1);
  const x = t => (t - from) / span * 100;
  const boundaries = [...new Set(flat.map(s => s.unit))].map(unit =>
    ({ unit, at: Math.min(...flat.filter(s => s.unit === unit).map(s => s.start)) }));

  const running = totals.reduce((a, t) => a + t.sum.EXECUTE, 0);
  const waiting = totals.reduce((a, t) => a + t.sum.WAIT + t.sum.TURN, 0);

  return <section className="panel thread-view" aria-labelledby="thread-view-title">
    <div className="panel-heading thread-view-head">
      <div>
        <h2 id="thread-view-title">What the threads really did</h2>
        <p>Each core is a POSIX thread in the C engine. Every thread recorded its own wall-clock timeline while it ran, and which hardware CPU the operating system put it on.</p>
      </div>
      <button type="button" className="button" onClick={onRerun} disabled={busy}>Record again</button>
    </div>

    <div className="thread-verdict">
      <p className="thread-verdict-nums">
        <span><strong>{us(running)}</strong> running tasks</span>
        <span><strong>{us(waiting)}</strong> waiting for each other</span>
      </p>
      <p>That is the whole recorded run. The schedule is identical on every run; these timings are not, because the operating system decides when each thread wakes.</p>
    </div>

    <div className="thread-controls">
      <label>Show the first
        <input type="range" min={1} max={Math.max(1, Math.min(lastUnit + 1, 24))} value={shown} onChange={e => setUnits(Number(e.target.value))} />
        <output>{shown} time unit{shown === 1 ? '' : 's'}</output>
      </label>
      <span className="thread-wall">{us(span)} of wall-clock time</span>
    </div>

    <div className="thread-rows">
      {visible.map((spans, core) => <div className="thread-row" key={core}>
        <div className="thread-label"><strong>Core {core}</strong>
          <small>{totals[core].cpus.length ? `CPU ${totals[core].cpus.slice(0, 4).join(', ')}${totals[core].cpus.length > 4 ? '…' : ''}` : 'CPU unknown'}</small></div>
        <svg className="thread-track" viewBox="0 0 100 10" preserveAspectRatio="none" role="img"
          aria-label={`Core ${core} thread: ${pct(totals[core].sum.EXECUTE, totals[core].all)} running tasks, ${pct(totals[core].sum.WAIT + totals[core].sum.TURN, totals[core].all)} waiting`}>
          {boundaries.map(b => <line key={b.unit} x1={x(b.at)} x2={x(b.at)} y1={0} y2={10} className="thread-tick" vectorEffect="non-scaling-stroke" />)}
          {[...spans].sort((a, b) => layer[a.kind] - layer[b.kind]).map((s, i) => <rect key={i} x={x(s.start)}
            width={Math.max(x(s.end) - x(s.start), s.kind === 'WAIT' ? 0 : 0.6)} y={s.kind === 'WAIT' ? 3.5 : 1} height={s.kind === 'WAIT' ? 3 : 8}
            fill={kinds[s.kind].color}><title>{`Core ${core}, t=${s.unit}: ${kinds[s.kind].label.toLowerCase()}, ${us(s.end - s.start)} on CPU ${s.cpu}`}</title></rect>)}
        </svg>
        <div className="thread-share" aria-hidden="true">
          {order.map(k => <i key={k} style={{ width: `${100 * totals[core].sum[k] / (totals[core].all || 1)}%`, background: kinds[k].color }} />)}
        </div>
      </div>)}
      <div className="thread-units" aria-hidden="true">
        {boundaries.map(b => <span key={b.unit} style={{ left: `${x(b.at)}%` }}>t={b.unit}</span>)}
      </div>
    </div>

    <div className="legend thread-legend">
      {order.map(k => <span key={k}><i style={{ background: kinds[k].color }} />{kinds[k].label}</span>)}
    </div>
  </section>;
}
