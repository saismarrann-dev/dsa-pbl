import { useEffect, useMemo, useRef, useState } from 'react';
import { describe, rankLabel, ruleFor } from '../lib/trace.js';

export const eventKinds = {
  ARRIVE: 'Arrival', DISPATCH: 'Dispatch', SWITCH: 'Switch', PREEMPT: 'Preempt',
  BLOCK: 'I/O block', WAKE: 'Wake-up', COMPLETE: 'Exit', IDLE: 'Idle', BOOST: 'Boost'
};

function EventRow({ event, trace, processes, current, future }) {
  const [open, setOpen] = useState(false);
  const meta = new Map(processes.map(p => [p.pid, p]));
  return <li className={`event-row ${event.kind.toLowerCase()} ${current ? 'current' : ''} ${future ? 'future' : ''}`}>
    <span className="event-time">t={event.t}</span>
    <span className={`event-kind ${event.kind.toLowerCase()}`}>{eventKinds[event.kind]}</span>
    <div className="event-text"><p>{describe(event, trace, processes)}</p>
      {event.ranked?.length > 1 && <>
        <button type="button" className="event-why" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Why?'} engine ranking of {event.ranked.length} ready processes</button>
        {open && <ol className="event-ranking">{event.ranked.map((row, i) =>
          <li key={row.pid} className={i === 0 ? 'chosen' : ''}><code>P{row.pid}</code> {meta.get(row.pid)?.name} <small>{rankLabel(trace.algorithm, row, i)}{row.tied ? ' · tied' : ''}</small></li>)}</ol>}
      </>}
    </div>
  </li>;
}

/* The engine's event stream as a narrated kernel log, one line per scheduling event. */
export default function EventLog({ state, trace, index }) {
  const [pid, setPid] = useState('all');
  const [future, setFuture] = useState(false);
  const [kinds, setKinds] = useState(() => new Set(Object.keys(eventKinds)));
  const events = useMemo(() => trace.events.filter(e => future || e.step <= index), [trace, index, future]);
  const shown = events.filter(e => kinds.has(e.kind) && (pid === 'all' || String(e.pid) === pid));
  const list = useRef(null);
  useEffect(() => {
    const row = list.current?.querySelector('.current');
    if (row && list.current) list.current.scrollTop = row.offsetTop - list.current.clientHeight / 2;
  }, [index, future, pid]);
  const rule = ruleFor(trace.algorithm);

  return <section className="panel event-log">
    <div className="panel-heading toolbar">
      <div><h2>Kernel event log</h2><p>Every arrival, dispatch, preemption, I/O block, wake-up, and exit as reported by the C engine, with the reason for each dispatch ({rule.short}; ties go to the {rule.tie}).</p></div>
      <div className="actions">
        <select aria-label="Filter events by process" value={pid} onChange={e => setPid(e.target.value)}>
          <option value="all">All processes</option>
          {state.processes.map(p => <option key={p.pid} value={p.pid}>P{p.pid} · {p.name}</option>)}
        </select>
        <label className="check-toggle"><input type="checkbox" checked={future} onChange={e => setFuture(e.target.checked)} /> Predict the rest</label>
      </div>
    </div>
    <div className="event-filters" role="group" aria-label="Event types shown">
      {Object.entries(eventKinds).map(([kind, label]) => <button type="button" key={kind} aria-pressed={kinds.has(kind)}
        className={`event-kind ${kind.toLowerCase()}`} onClick={() => setKinds(old => {
          const next = new Set(old);
          if (next.has(kind)) next.delete(kind); else next.add(kind);
          return next;
        })}>{label}</button>)}
    </div>
    <ol className="event-list" ref={list} aria-live="polite">
      {shown.map((event, i) => <EventRow key={`${event.step}-${event.kind}-${event.pid}-${i}`} event={event} trace={trace} processes={state.processes}
        current={event.step === index} future={event.step > index} />)}
      {!shown.length && <li className="empty">No events yet. Press Step forward to watch the scheduler work.</li>}
    </ol>
  </section>;
}

/* Compact "what just happened" strip for the latest step. */
export function LastStep({ state, trace, index }) {
  const events = trace ? trace.events.filter(e => e.step === index) : [];
  return <section className="panel last-step" aria-live="polite" aria-label="What happened in the latest step">
    <div className="last-step-head"><small>Latest step</small><strong>{index === 0 ? 't = 0' : `t = ${trace.steps[index - 1].t} → ${trace.steps[index].t}`}</strong></div>
    <ul>{events.length ? events.map((e, i) => <li key={i}><span className={`event-kind ${e.kind.toLowerCase()}`}>{eventKinds[e.kind]}</span>{describe(e, trace, state.processes)}</li>)
      : <li className="muted">{index === 0 ? 'Press Step forward to run the first CPU unit.'
        : trace.steps[index].ran ? `P${trace.steps[index].ran} ran for one more unit; nothing else changed.`
        : trace.steps[index].loading ? `The CPU spent this unit switching context to P${trace.steps[index].loading}.` : 'Nothing changed in this step.'}</li>}</ul>
  </section>;
}
