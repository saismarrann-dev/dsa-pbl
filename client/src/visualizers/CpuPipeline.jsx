export default function CpuPipeline({ state, running, candidate, nextEvent }) {
  const active = Boolean(running);
  const completedRatio = state.total ? state.completed / state.total : 0;
  const blocked = state.processes.filter(process => process.state === 'BLOCKED');
  const burstProgress = running && running.burst ? Math.min(1, running.executed / running.burst) : 0;
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const dashOffset = ringCircumference * (1 - burstProgress);

  return <section className="silicon-stage" aria-label="Live CPU execution pipeline">
    <div className="pipeline-nodes">
      <div className="stage-node">
        <div className="stage-head"><span>Event heap</span></div>
        <div className="stage-value">{state.structures.future.length}</div>
        <div className="stage-sub">{nextEvent ? `Next: P${nextEvent.pid} at t=${nextEvent.key}` : 'No pending events'}</div>
      </div>
      <svg className="bus-svg" viewBox="0 0 80 28" aria-hidden="true">
        <line x1="2" y1="14" x2="78" y2="14" className="bus-track" />
        <line x1="2" y1="14" x2="78" y2="14" className={`bus-pulse ${state.structures.future.length ? 'live' : ''}`} />
        <polygon points="72,10 79,14 72,18" className="bus-arrow" />
      </svg>
      <div className="stage-node">
        <div className="stage-head"><span>Ready set: {state.algorithm}</span></div>
        <div className="stage-value">{state.ready}</div>
        <div className="stage-sub">{candidate ? `Next: P${candidate.pid} (${candidate.name})` : 'Queue empty'}</div>
      </div>
      <svg className="bus-svg" viewBox="0 0 80 28" aria-hidden="true">
        <line x1="2" y1="14" x2="78" y2="14" className="bus-track" />
        <line x1="2" y1="14" x2="78" y2="14" className={`bus-pulse ${active || state.ready ? 'live' : ''}`} />
        <polygon points="72,10 79,14 72,18" className="bus-arrow" />
      </svg>
      <div className={`cpu-core ${active ? 'executing' : 'idle'}`}>
        <svg className="cpu-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="45" className="cpu-outer-ring" strokeDasharray="10 6 4 6" />
          <circle cx="50" cy="50" r={ringRadius} className="cpu-track-ring" />
          <circle cx="50" cy="50" r={ringRadius} className="cpu-progress-ring"
            strokeDasharray={ringCircumference} strokeDashoffset={dashOffset} transform="rotate(-90 50 50)" />
        </svg>
        <div className="cpu-core-inner">
          <span className="cpu-label">{active ? (state.switching ? 'Core 0 · switching' : 'Core 0 running') : 'Core 0 idle'}</span>
          <strong>{running ? `P${running.pid}` : 'Idle'}</strong>
          <small>{running ? `${running.executed}/${running.burst} units` : `t = ${state.simulationTime}`}</small>
        </div>
      </div>
      <svg className="bus-svg" viewBox="0 0 80 28" aria-hidden="true">
        <line x1="2" y1="14" x2="78" y2="14" className="bus-track" />
        <line x1="2" y1="14" x2="78" y2="14" className={`bus-pulse ${state.completed > 0 || blocked.length > 0 ? 'live' : ''}`} />
        <polygon points="72,10 79,14 72,18" className="bus-arrow" />
      </svg>
      <div className="stage-node">
        <div className="stage-head"><span>Completed</span></div>
        <div className="stage-value">{state.completed}<small>/{state.total}</small></div>
        <div className="stage-bar" aria-hidden="true"><div className="stage-bar-fill" style={{ transform: `scaleX(${completedRatio})` }} /></div>
        <div className="stage-sub">{blocked.length ? `${blocked.length} waiting on I/O` : 'None waiting on I/O'}</div>
      </div>
    </div>
  </section>;
}
