import { AnimatePresence, motion } from 'motion/react';

export default function CpuPipeline({ state, running, candidate, nextEvent }) {
  const active = Boolean(running);
  const completedRatio = state.total ? state.completed / state.total : 0;
  const blocked = state.processes.filter(p => p.state === 'BLOCKED');
  const burstProgress = running && running.burst ? Math.min(1, running.executed / running.burst) : 0;
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const dashOffset = ringCircumference * (1 - burstProgress);

  return (
    <section className="silicon-stage" aria-label="Live CPU execution pipeline">
      <div className="silicon-grid" aria-hidden="true" />
      <div className="pipeline-nodes">
        {/* Stage 1: Future Events */}
        <div className="stage-node">
          <div className="stage-head">
            <span className="stage-dot future" />
            <span>EVENT HEAP</span>
          </div>
          <div className="stage-value">{state.structures.future.length}</div>
          <div className="stage-sub">
            {nextEvent ? `Next: P${nextEvent.pid} @ t=${nextEvent.key}` : 'No pending events'}
          </div>
        </div>

        {/* Bus 1 -> 2 */}
        <svg className="bus-svg" viewBox="0 0 80 28" aria-hidden="true">
          <line x1="2" y1="14" x2="78" y2="14" className="bus-track" />
          <motion.line
            x1="2" y1="14" x2="78" y2="14"
            className={`bus-pulse ${state.structures.future.length ? 'live' : ''}`}
            strokeDasharray="8 12"
            animate={{ strokeDashoffset: state.structures.future.length ? [-40, 0] : 0 }}
            transition={{ repeat: Infinity, duration: 1.1, ease: 'linear' }}
          />
          <polygon points="72,10 79,14 72,18" className="bus-arrow" />
        </svg>

        {/* Stage 2: Ready Set */}
        <div className="stage-node">
          <div className="stage-head">
            <span className="stage-dot ready" />
            <span>READY · {state.algorithm}</span>
          </div>
          <div className="stage-value">{state.ready}</div>
          <div className="stage-sub">
            {candidate ? `Next: P${candidate.pid} (${candidate.name})` : 'Queue empty'}
          </div>
        </div>

        {/* Bus 2 -> 3 */}
        <svg className="bus-svg" viewBox="0 0 80 28" aria-hidden="true">
          <line x1="2" y1="14" x2="78" y2="14" className="bus-track" />
          <motion.line
            x1="2" y1="14" x2="78" y2="14"
            className={`bus-pulse ${active || state.ready ? 'live' : ''}`}
            strokeDasharray="8 12"
            animate={{ strokeDashoffset: active || state.ready ? [-40, 0] : 0 }}
            transition={{ repeat: Infinity, duration: 0.75, ease: 'linear' }}
          />
          <polygon points="72,10 79,14 72,18" className="bus-arrow" />
        </svg>

        {/* Stage 3: CPU Core Reactor */}
        <div className={`cpu-core ${active ? 'executing' : 'idle'}`}>
          <svg className="cpu-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
            {/* Outer rotating segmented ring when active */}
            <motion.circle
              cx="50" cy="50" r="45"
              className="cpu-outer-ring"
              strokeDasharray="10 6 4 6"
              animate={{ rotate: active ? 360 : 0 }}
              transition={active ? { repeat: Infinity, duration: 6, ease: 'linear' } : { duration: 0.4 }}
              style={{ transformOrigin: '50px 50px' }}
            />
            {/* Background track */}
            <circle cx="50" cy="50" r={ringRadius} className="cpu-track-ring" />
            {/* Execution progress arc */}
            <motion.circle
              cx="50" cy="50" r={ringRadius}
              className="cpu-progress-ring"
              strokeDasharray={ringCircumference}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}
              style={{ transform: 'rotate(-90deg)', transformOrigin: '50px 50px' }}
            />
          </svg>

          {/* Context switch shockwave */}
          <AnimatePresence>
            {running && (
              <motion.div
                key={`pulse-${running.pid}-${state.metrics.switches}`}
                className="cpu-shockwave"
                initial={{ scale: 0.7, opacity: 0.75 }}
                animate={{ scale: 1.45, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.65, ease: 'easeOut' }}
              />
            )}
          </AnimatePresence>

          <div className="cpu-core-inner">
            <span className="cpu-label">{active ? 'CORE 0 · EXEC' : 'CORE 0 · IDLE'}</span>
            <AnimatePresence mode="wait">
              <motion.strong
                key={running ? running.pid : 'idle'}
                initial={{ opacity: 0, scale: 0.8, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.8, y: -4 }}
                transition={{ type: 'spring', stiffness: 450, damping: 24 }}
              >
                {running ? `P${running.pid}` : '—'}
              </motion.strong>
            </AnimatePresence>
            <small>{running ? `${running.executed}/${running.burst}u` : `t = ${state.simulationTime}`}</small>
          </div>
        </div>

        {/* Bus 3 -> 4 */}
        <svg className="bus-svg" viewBox="0 0 80 28" aria-hidden="true">
          <line x1="2" y1="14" x2="78" y2="14" className="bus-track" />
          <motion.line
            x1="2" y1="14" x2="78" y2="14"
            className={`bus-pulse ${state.completed > 0 || blocked.length > 0 ? 'live' : ''}`}
            strokeDasharray="8 12"
            animate={{ strokeDashoffset: state.completed > 0 || blocked.length > 0 ? [-40, 0] : 0 }}
            transition={{ repeat: Infinity, duration: 1.0, ease: 'linear' }}
          />
          <polygon points="72,10 79,14 72,18" className="bus-arrow" />
        </svg>

        {/* Stage 4: I/O & Completed */}
        <div className="stage-node">
          <div className="stage-head">
            <span className="stage-dot done" />
            <span>RETIRED {blocked.length ? `· ${blocked.length} I/O` : ''}</span>
          </div>
          <div className="stage-value">{state.completed}<small>/{state.total}</small></div>
          <div className="stage-bar" aria-hidden="true">
            <motion.div
              className="stage-bar-fill"
              animate={{ width: `${completedRatio * 100}%` }}
              transition={{ type: 'spring', stiffness: 220, damping: 26 }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
