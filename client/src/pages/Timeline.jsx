import Gantt from '../charts/Gantt.jsx';
import { Intro, SimulationControls } from './Dashboard.jsx';

export default function Timeline(props) {
  const { state } = props;
  return <>
    <Intro title="CPU timeline" description="Follow execution, idle gaps, and context switches in simulated time." />
    <SimulationControls {...props} />
    <section className="panel"><Gantt key={`timeline-${state.status === 'INITIAL'}`} timeline={state.timeline}
      processes={state.processes} time={state.simulationTime} /></section>
  </>;
}
