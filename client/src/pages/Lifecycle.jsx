import { useReducedMotion } from 'motion/react';
import { Intro, SimulationControls } from './Dashboard.jsx';
import StateDiagram from '../visualizers/StateDiagram.jsx';
import EventLog, { LastStep } from '../components/EventLog.jsx';
import MetricDerivation from '../components/MetricDerivation.jsx';
import PredictQuiz from '../components/PredictQuiz.jsx';
import { colorFor, ruleFor, useTrace } from '../lib/trace.js';
import { Fly, policyPoster, staggered } from '../site/kit.jsx';

export function TraceStatus({ state, error, loading }) {
  if (!state.total) return <p className="panel empty tall-empty">Add a process or load a workload preset to see its lifecycle.</p>;
  if (error) return <p role="alert" className="error banner">{error}</p>;
  if (loading) return <p className="panel loading" role="status">Replaying the workload in the C engine…</p>;
  return null;
}

const waiting = [
  { id: 'NEW', title: 'New', note: 'not arrived yet' },
  { id: 'READY', title: 'Ready', note: 'waiting for the CPU' },
  { id: 'BLOCKED', title: 'Blocked', note: 'waiting on I/O' },
  { id: 'COMPLETED', title: 'Exit', note: 'finished' }
];

/* A glanceable count of where every process is: the CPU in one big card, the other four states beside it. */
function StateBand({ state, still }) {
  const running = state.processes.find(p => p.state === 'RUNNING');
  const loading = state.switching && !running;
  return <section className="lc-band" aria-label="Processes in each state">
    <Fly as="div" className="lc-cpu" still={still} offset={staggered(0)} from={{ y: 80, rotateX: 40, scale: 0.92 }}>
      <span className="lc-cpu-label">On the CPU</span>
      {running ? <>
        <strong><i style={{ background: colorFor(state.processes, running.pid) }} aria-hidden="true" />P{running.pid}</strong>
        <small>{running.name}, {running.remaining} {running.remaining === 1 ? 'unit' : 'units'} left</small>
      </> : <>
        <strong className="idle">{loading ? 'Switching' : 'Idle'}</strong>
        <small>{loading ? 'The CPU is loading the next process.' : state.status === 'INITIAL' ? 'Press Step forward to dispatch the first process.' : 'No process holds the CPU right now.'}</small>
      </>}
    </Fly>
    {waiting.map((s, i) => {
      const list = state.processes.filter(p => p.state === s.id);
      return <Fly as="div" key={s.id} className={`lc-state lc-state-${s.id.toLowerCase()}`} still={still} offset={staggered(i + 1)}
        from={{ y: 90, rotateY: -50, rotate: -4, z: -120 }}>
        <div className="lc-state-head"><span>{s.title}</span><strong>{list.length}</strong></div>
        <small>{s.note}</small>
        <ul className="lc-chips" aria-label={`${s.title}: ${list.length ? list.map(p => `P${p.pid}`).join(', ') : 'none'}`}>
          {list.slice(0, 6).map(p => <li key={p.pid}><i style={{ background: colorFor(state.processes, p.pid) }} />P{p.pid}</li>)}
          {list.length > 6 && <li className="lc-more">+{list.length - 6}</li>}
        </ul>
      </Fly>;
    })}
  </section>;
}

/* The policy's dispatch rule beside its poster, so the latest step can be read against it. */
function PolicyRule({ algorithm }) {
  const rule = ruleFor(algorithm);
  if (!rule) return null;
  return <section className="panel lc-rule" aria-label="Dispatch rule">
    <img src={policyPoster(algorithm)} alt="" />
    <div>
      <small>How {algorithm === 'PRIORITY' ? 'Priority' : algorithm} picks</small>
      <strong>{rule.short[0].toUpperCase() + rule.short.slice(1)}.</strong>
      <p>Ties go to the {rule.tie}.</p>
    </div>
  </section>;
}

export default function Lifecycle(props) {
  const { state } = props;
  const { trace, index, error, loading } = useTrace(state);
  const still = useReducedMotion();
  return <>
    <Intro title="Process lifecycle" description="Watch every process move through the five-state model, and read why the scheduler made each decision." />
    <SimulationControls {...props} />
    <TraceStatus state={state} error={error} loading={loading} />
    {trace && <>
      <StateBand state={state} still={still} />
      <div className="lifecycle-grid">
        <section className="panel lc-model">
          <div className="panel-heading"><h2>Five-state model, <span>live.</span></h2>
            <p>Tokens show where each process is now. Highlighted arrows are the transitions taken in the latest step; badges count them over the run.</p></div>
          <StateDiagram state={state} trace={trace} index={index} />
        </section>
        <div className="lc-side">
          <LastStep state={state} trace={trace} index={index} />
          <PolicyRule algorithm={state.algorithm} />
        </div>
      </div>
      {trace.truncated && <p className="error banner">This run is long, so the trace stops after 4096 steps.</p>}
      <PredictQuiz state={state} busy={props.busy} mutate={props.mutate} />
      <EventLog state={state} trace={trace} index={index} />
      <MetricDerivation state={state} />
    </>}
  </>;
}
