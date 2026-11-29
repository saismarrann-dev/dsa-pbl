import Gantt from '../charts/Gantt.jsx';
import ProcessLanes from '../charts/ProcessLanes.jsx';
import TraceCharts from '../charts/TraceCharts.jsx';
import { Intro, SimulationControls } from './Dashboard.jsx';
import { TraceStatus } from './Lifecycle.jsx';
import { useTrace } from '../lib/trace.js';

export default function Timeline(props) {
  const { state } = props;
  const { trace, index, error, loading } = useTrace(state);
  return <>
    <Intro title="CPU timeline" description="Follow execution, idle gaps, and context switches in simulated time, and see what every process was doing meanwhile." />
    <SimulationControls {...props} />
    <section className="panel"><Gantt key={`timeline-${state.status === 'INITIAL'}`} timeline={state.timeline}
      processes={state.processes} time={state.simulationTime} /></section>
    {state.total > 0 && <TraceStatus state={state} error={error} loading={loading} />}
    {trace && <>
      <ProcessLanes state={state} trace={trace} index={index} />
      <TraceCharts state={state} trace={trace} index={index} />
    </>}
  </>;
}
