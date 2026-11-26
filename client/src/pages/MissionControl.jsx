import { useState } from 'react';
import { Intro, SimulationControls } from './Dashboard.jsx';
import ThreeCpuScene from '../visualizers/ThreeCpuScene.jsx';
import PixiCircuitCanvas from '../visualizers/PixiCircuitCanvas.jsx';
import OscilloscopeCanvas from '../visualizers/OscilloscopeCanvas.jsx';
import PhysicsScheduler from '../visualizers/PhysicsScheduler.jsx';

const modes = [
  ['all', 'All Engines'],
  ['three', '3D WebGL (Three.js)'],
  ['pixi', 'GPU Particles (PixiJS)'],
  ['physics', '2D Physics (Matter.js)'],
  ['scope', 'Oscilloscope']
];

export default function MissionControl(props) {
  const { state } = props;
  const [view, setView] = useState('all');

  return <>
    <Intro title="Mission Control" description="3D WebGL CPU die, GPU particle buses, live kernel oscilloscope, and 2D gravity physics.">
      <div className="segmented" aria-label="Engine view">
        {modes.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>
    </Intro>
    <SimulationControls {...props} />
    <div className={view === 'all' ? 'mission-grid' : 'mission-single'}>
      {(view === 'all' || view === 'three') && <ThreeCpuScene state={state} />}
      {(view === 'all' || view === 'physics') && <PhysicsScheduler state={state} />}
      {(view === 'all' || view === 'pixi') && <PixiCircuitCanvas state={state} />}
      {(view === 'all' || view === 'scope') && <OscilloscopeCanvas state={state} />}
    </div>
  </>;
}
