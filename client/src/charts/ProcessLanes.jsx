import { useMemo, useState } from 'react';
import { colorFor, lanesUntil, stateLabels } from '../lib/trace.js';

const order = ['RUNNING', 'READY', 'SWITCH', 'BLOCKED', 'NEW', 'COMPLETED'];

/* One swimlane per process, computed by the C engine: where every process is at every moment,
   not just who holds the CPU. Ready (striped) time is exactly the waiting time the metrics average. */
export default function ProcessLanes({ state, trace, index }) {
  const [future, setFuture] = useState(false);
  const now = trace.steps[index].t;
  const end = future ? trace.steps.at(-1).t : Math.max(1, now);
  const lanes = useMemo(() => future ? trace.lanes : lanesUntil(trace, now), [trace, now, future]);
  const meta = new Map(state.processes.map(p => [p.pid, p]));
  const grid = Math.max(1, Math.ceil(end / 12));
  const ticks = [...Array(Math.floor(end / grid) + 1)].map((_, i) => i * grid);
  const shown = order.filter(s => s !== 'SWITCH' || state.switchCost > 0);

  return <section className="panel lanes-panel">
    <div className="panel-heading toolbar">
      <div><h2>Process state lanes</h2><p>Each row is one process. Striped time is waiting in the ready set, which is what “waiting time” measures.</p></div>
      <label className="check-toggle"><input type="checkbox" checked={future} onChange={e => setFuture(e.target.checked)} /> Show projected full run</label>
    </div>
    {index === 0 && !future ? <p className="empty">Step the simulation to draw process states over time, or show the projected run.</p> :
      <div className="lanes">
        <div className="lanes-ruler" aria-hidden="true">{ticks.map(t => <span key={t} style={{ left: `${t / end * 100}%` }}>{t}</span>)}</div>
        {lanes.map(lane => {
          const p = meta.get(lane.pid);
          const waited = lane.spans.filter(s => s.state === 'READY' || s.state === 'SWITCH').reduce((sum, s) => sum + s.end - s.start, 0);
          return <div className="lane" key={lane.pid}>
            <div className="lane-label"><code>P{lane.pid}</code><span>{p?.name}</span><small>waited {waited}</small></div>
            <div className="lane-track">
              {lane.spans.map((span, i) => <span key={i} className={`lane-span ${span.state.toLowerCase()} ${span.start >= now ? 'future' : ''}`}
                style={{ left: `${span.start / end * 100}%`, width: `${(span.end - span.start) / end * 100}%`, '--lane-color': colorFor(state.processes, lane.pid) }}
                title={`P${lane.pid}: ${stateLabels[span.state]} from t=${span.start} to t=${span.end} (${span.end - span.start} units)`} />)}
              {future && <i className="lane-now" style={{ left: `${now / end * 100}%` }} aria-hidden="true" />}
            </div>
          </div>;
        })}
      </div>}
    <div className="legend">{shown.map(s => <span key={s}><i className={`lane-key ${s.toLowerCase()}`} />{stateLabels[s]}</span>)}
      {future && <span><i className="lane-key now" />Current time</span>}</div>
  </section>;
}
