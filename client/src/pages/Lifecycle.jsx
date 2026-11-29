import { Intro, SimulationControls } from './Dashboard.jsx';
import StateDiagram from '../visualizers/StateDiagram.jsx';
import EventLog, { LastStep } from '../components/EventLog.jsx';
import MetricDerivation from '../components/MetricDerivation.jsx';
import PredictQuiz from '../components/PredictQuiz.jsx';
import { useTrace } from '../lib/trace.js';

export function TraceStatus({ state, error, loading }) {
  if (!state.total) return <p className="panel empty tall-empty">Add a process or load a workload preset to see its lifecycle.</p>;
  if (error) return <p role="alert" className="error banner">{error}</p>;
  if (loading) return <p className="panel loading" role="status">Replaying the workload in the C engine…</p>;
  return null;
}

export default function Lifecycle(props) {
  const { state } = props;
  const { trace, index, error, loading } = useTrace(state);
  return <>
    <Intro title="Process lifecycle" description="Watch every process move through the five-state model, and read why the scheduler made each decision." />
    <SimulationControls {...props} />
    <TraceStatus state={state} error={error} loading={loading} />
    {trace && <>
      <div className="lifecycle-grid">
        <section className="panel">
          <div className="panel-heading"><h2>Five-state process model</h2>
            <p>Tokens show where each process is now. Highlighted arrows are the transitions taken in the latest step; badges count them over the run.</p></div>
          <StateDiagram state={state} trace={trace} index={index} />
        </section>
        <LastStep state={state} trace={trace} index={index} />
      </div>
      {trace.truncated && <p className="error banner">This run is long, so the trace stops after 4096 steps.</p>}
      <PredictQuiz state={state} busy={props.busy} mutate={props.mutate} />
      <EventLog state={state} trace={trace} index={index} />
      <MetricDerivation state={state} />
    </>}
  </>;
}
