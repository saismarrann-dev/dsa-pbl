import { useEffect, useMemo, useRef, useState } from 'react';
import { allEvents, ruleFor, stepEvents } from '../lib/trace.js';

export const eventKinds = {
  arrive: 'Arrival', dispatch: 'Dispatch', switch: 'Switch', preempt: 'Preempt',
  block: 'I/O block', wake: 'Wake-up', complete: 'Exit', idle: 'Idle'
};

function EventRow({ event, current, future }) {
  const [open, setOpen] = useState(false);
  return <li className={`event-row ${event.kind} ${current ? 'current' : ''} ${future ? 'future' : ''}`}>
    <span className="event-time">t={event.t}</span>
    <span className={`event-kind ${event.kind}`}>{eventKinds[event.kind]}</span>
    <div className="event-text"><p>{event.text}</p>
      {event.ranked?.length > 1 && <>
        <button type="button" className="event-why" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Why?'} ranking of {event.ranked.length} ready processes</button>
        {open && <ol className="event-ranking">{event.ranked.map(row =>
          <li key={row.pid} className={row.pid === event.pid ? 'chosen' : ''}><code>P{row.pid}</code> {row.name} <small>{row.label}</small></li>)}</ol>}
      </>}
    </div>
  </li>;
}

/* The full run as a narrated kernel log, one line per scheduling event. */
export default function EventLog({ state, trace, index }) {
  const [pid, setPid] = useState('all');
  const [future, setFuture] = useState(false);
  const [kinds, setKinds] = useState(() => new Set(Object.keys(eventKinds)));
  const events = useMemo(() => allEvents(trace, state.processes, future ? trace.steps.length - 1 : index), [trace, state.processes, index, future]);
  const shown = events.filter(e => kinds.has(e.kind) && (pid === 'all' || String(e.pid) === pid));
  const list = useRef(null);
  useEffect(() => {
    const row = list.current?.querySelector('.current');
    if (row && list.current) list.current.scrollTop = row.offsetTop - list.current.clientHeight / 2;
  }, [index, future, pid]);
  const rule = ruleFor(trace.algorithm);

  return <section className="panel event-log">
    <div className="panel-heading toolbar">
      <div><h2>Kernel event log</h2><p>Every arrival, dispatch, preemption, I/O block, wake-up, and exit, with the reason for each dispatch ({rule.short}; ties go to the {rule.tie}).</p></div>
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
        className={`event-kind ${kind}`} onClick={() => setKinds(old => {
          const next = new Set(old);
          if (next.has(kind)) next.delete(kind); else next.add(kind);
          return next;
        })}>{label}</button>)}
    </div>
    <ol className="event-list" ref={list} aria-live="polite">
      {shown.map((event, i) => <EventRow key={`${event.step}-${event.kind}-${event.pid}-${i}`} event={event}
        current={event.step === index} future={event.step > index} />)}
      {!shown.length && <li className="empty">No events yet. Press Step forward to watch the scheduler work.</li>}
    </ol>
  </section>;
}

/* Compact "what just happened" strip for the latest step. */
export function LastStep({ state, trace, index }) {
  const events = trace ? (index === 0 ? allEvents(trace, state.processes, 0) : stepEvents(trace, index, state.processes)) : [];
  return <section className="panel last-step" aria-live="polite" aria-label="What happened in the latest step">
    <div className="last-step-head"><small>Latest step</small><strong>{index === 0 ? 't = 0' : `t = ${trace.steps[index - 1].t} → ${trace.steps[index].t}`}</strong></div>
    <ul>{events.length ? events.map((e, i) => <li key={i}><span className={`event-kind ${e.kind}`}>{eventKinds[e.kind]}</span>{e.text}</li>)
      : <li className="muted">Nothing has happened yet.</li>}</ul>
  </section>;
}
