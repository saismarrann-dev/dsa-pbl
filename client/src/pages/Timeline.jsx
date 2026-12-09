import { useReducedMotion } from 'motion/react';
import Gantt from '../charts/Gantt.jsx';
import ProcessLanes from '../charts/ProcessLanes.jsx';
import TraceCharts from '../charts/TraceCharts.jsx';
import { Intro, SimulationControls } from './Dashboard.jsx';
import { TraceStatus } from './Lifecycle.jsx';
import { colorFor, useTrace } from '../lib/trace.js';
import { Fly, policyPoster, staggered, tile } from '../site/kit.jsx';

/* Busy, idle and switch time, read straight off the engine's recorded timeline. */
function totals(timeline) {
  const sum = test => timeline.filter(test).reduce((total, s) => total + s.end - s.start, 0);
  return { busy: sum(s => s.pid !== null && !s.overhead), idle: sum(s => s.pid === null), overhead: sum(s => s.overhead) };
}

/* A big section title in the site look: black first half, grey second half. */
function Heading({ eyebrow, title, grey, children }) {
  return <header className="tl-head">
    <p className="site-eyebrow">{eyebrow}</p>
    <h2>{title} <span>{grey}</span></h2>
    {children && <p className="tl-head-text">{children}</p>}
  </header>;
}

/* The lime clock band: the time, who holds the CPU now, and how far through the workload the run is. */
function NowBand({ state }) {
  const running = state.processes.find(p => p.pid === state.runningProcess);
  const done = state.status === 'DONE';
  const holder = running ? `P${running.pid}` : done ? 'Done' : 'Idle';
  const detail = running ? `${running.name}, ${state.switching ? 'loading (context switch)' : `${running.remaining} left`}`
    : done ? 'Every process has finished.' : state.status === 'INITIAL' ? 'Press Start or Step forward to begin.' : 'No process holds the CPU at this tick.';
  const progress = state.total ? state.completed / state.total : 0;
  return <section className="tl-now" aria-label="Current time and CPU holder">
    <img className="tl-now-poster" src={policyPoster(state.algorithm)} alt="" draggable="false" />
    <div className="tl-now-time"><span>t =</span><strong>{String(state.simulationTime).padStart(2, '0')}</strong></div>
    <div className="tl-now-cpu">
      <small>On the CPU</small>
      <strong className={running ? '' : 'is-idle'}>
        {running && <i style={{ background: colorFor(state.processes, running.pid) }} />}{holder}
      </strong>
      <p>{detail}</p>
    </div>
    <div className="tl-now-progress">
      <small>Finished</small>
      <strong>{state.completed}<span>/{state.total}</span></strong>
      <div className="tl-bar" role="progressbar" aria-label="Processes finished" aria-valuemin={0} aria-valuemax={state.total} aria-valuenow={state.completed}>
        <i style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  </section>;
}

function Stats({ state, still }) {
  const { busy, idle, overhead } = totals(state.timeline);
  const cards = [
    ['cobalt', 'Busy time', busy, 'units a process ran', 3],
    ['yellow', 'Idle time', idle, 'units with nothing ready', 9],
    ['orange', 'Context switches', state.metrics.switches, overhead ? `${overhead} units lost to switching` : 'switches are free in this run', 14],
    ['pink', 'CPU utilization', `${state.metrics.utilization.toFixed(0)}%`, 'busy time ÷ elapsed time', 20]
  ];
  return <div className="tl-stats site-3d">
    {cards.map(([tone, label, value, note, art], i) =>
      <Fly key={label} as="article" className={`tl-stat tl-${tone}`} still={still} offset={staggered(i, 0.04)}
        from={{ y: 120, rotateX: -40, rotateY: i % 2 ? 18 : -18, z: -160, scale: 0.9 }}>
        <img src={tile(art)} alt="" draggable="false" />
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{note}</small>
      </Fly>)}
  </div>;
}

export default function Timeline(props) {
  const { state } = props;
  const still = useReducedMotion();
  const { trace, index, error, loading } = useTrace(state);
  return <>
    <Intro title="CPU timeline" description="Follow execution, idle gaps, and context switches in simulated time, and see what every process was doing meanwhile." />
    <SimulationControls {...props} />
    <NowBand state={state} />
    <Stats state={state} still={still} />
    <Heading eyebrow="CPU execution" title="One CPU, block by block." grey="Hover any slice for the details.">
      Each block is a stretch of time one process held the CPU. Striped blocks are idle; CS blocks are time spent switching.
    </Heading>
    <section className="panel tl-gantt"><Gantt key={`timeline-${state.status === 'INITIAL'}`} timeline={state.timeline}
      processes={state.processes} time={state.simulationTime} /></section>
    {state.total > 0 && <TraceStatus state={state} error={error} loading={loading} />}
    {trace && <>
      <Heading eyebrow="Meanwhile" title="Everyone else," grey="row by row." />
      <ProcessLanes state={state} trace={trace} index={index} />
      <Heading eyebrow="The policy’s view" title="What the scheduler" grey="was weighing." />
      <TraceCharts state={state} trace={trace} index={index} />
    </>}
  </>;
}
