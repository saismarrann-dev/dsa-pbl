import { lazy, Suspense, useMemo, useState } from 'react';
import { Intro, SimulationControls } from './Dashboard.jsx';
import Icon from '../components/Icon.jsx';
import { describe, useTrace } from '../lib/trace.js';
import { snapshot, useTracePlayer } from '../lib/tracePlayer.js';
import { useSonification } from '../lib/sonify.js';
import { eventKinds } from '../components/EventLog.jsx';
import { TraceStatus } from './Lifecycle.jsx';

const ProcessOrbit = lazy(() => import('../visualizers/ProcessOrbit.jsx'));
const ThreeCpuScene = lazy(() => import('../visualizers/ThreeCpuScene.jsx'));
const PixiCircuitCanvas = lazy(() => import('../visualizers/PixiCircuitCanvas.jsx'));
const OscilloscopeCanvas = lazy(() => import('../visualizers/OscilloscopeCanvas.jsx'));
const PhysicsScheduler = lazy(() => import('../visualizers/PhysicsScheduler.jsx'));

const modes = [
  ['orbit', 'Process orbit'],
  ['three', 'CPU die'],
  ['pixi', 'Particle bus'],
  ['scope', 'Oscilloscope'],
  ['physics', 'Physics']
];

function Player({ player, trace, liveIndex, sound }) {
  const t = trace.steps[player.index].t;
  const projected = player.index > liveIndex;
  return <section className="panel player" aria-label="Trace playback">
    <div className="player-buttons">
      <button type="button" className="icon-button bordered" aria-label="Previous step" disabled={player.index === 0} onClick={() => player.seek(player.index - 1)}><Icon name="left" /></button>
      <button type="button" className="button primary" onClick={player.toggle}>
        <Icon name={player.playing ? 'pause' : 'play'} />{player.playing ? 'Pause' : player.index >= player.last ? 'Replay' : 'Play'}
      </button>
      <button type="button" className="icon-button bordered" aria-label="Next step" disabled={player.index >= player.last} onClick={() => player.seek(player.index + 1)}><Icon name="right" /></button>
    </div>
    <label className="player-scrub">
      <span>t = {t}{projected && <em> projected</em>}</span>
      <input type="range" min="0" max={player.last} value={player.index} aria-label="Scrub through the run"
        onChange={e => player.seek(Number(e.target.value))} style={{ '--live': `${(liveIndex / Math.max(1, player.last)) * 100}%` }} />
    </label>
    <label className="player-speed">Speed
      <select value={player.speed} onChange={e => player.setSpeed(Number(e.target.value))}>
        {[0.5, 1, 2, 4].map(s => <option key={s} value={s}>{s}×</option>)}
      </select></label>
    <label className="check-toggle"><input type="checkbox" checked={player.follow} onChange={e => player.followLive(e.target.checked)} /> Follow live run</label>
    <button type="button" className={`button ${sound.enabled ? 'sound-on' : ''}`} aria-pressed={sound.enabled} onClick={sound.toggle}>
      <Icon name="pulse" /> {sound.enabled ? 'Sound on' : 'Sound off'}
    </button>
  </section>;
}

function Hud({ snap, trace, processes }) {
  const running = snap.bodies.find(b => b.state === 'RUNNING');
  const next = snap.bodies.find(b => b.rank === 0);
  const counts = snap.bodies.reduce((acc, b) => ({ ...acc, [b.state]: (acc[b.state] ?? 0) + 1 }), {});
  return <>
    <div className="hud hud-top">
      <strong>{trace.algorithm === 'PRIORITY' ? 'Priority' : trace.algorithm} · t = {snap.step.t}</strong>
      <span>{snap.step.loading ? `Switching context to P${snap.step.loading}`
        : running ? `P${running.pid} on the CPU, ${running.remaining} of ${running.burst} units left`
        : next && snap.step.ran ? `P${snap.step.ran} just left the CPU; P${next.pid} is dispatched next`
        : next ? `CPU free; P${next.pid} is dispatched next` : 'CPU idle: nothing is ready'}</span>
    </div>
    <dl className="hud hud-legend">
      <div><dt>Inner rings</dt><dd>Ready, nearest runs next ({counts.READY ?? 0})</dd></div>
      <div><dt>Red belt</dt><dd>Blocked on I/O ({counts.BLOCKED ?? 0})</dd></div>
      <div><dt>Upper halo</dt><dd>Finished ({counts.COMPLETED ?? 0})</dd></div>
      <div><dt>Below</dt><dd>Not arrived yet ({counts.NEW ?? 0})</dd></div>
      <div><dt>Size</dt><dd>Remaining CPU burst</dd></div>
    </dl>
    <ul className="hud hud-events" aria-live="polite">
      {snap.events.length ? snap.events.map((e, i) => <li key={`${snap.step.t}-${i}`}>
        <span className={`event-kind ${e.kind.toLowerCase()}`}>{eventKinds[e.kind]}</span>{describe(e, trace, processes)}</li>)
        : <li className="quiet">{snap.step.ran ? `P${snap.step.ran} runs one more unit.` : 'Waiting for the next step.'}</li>}
    </ul>
  </>;
}

function Orbit({ state, trace, liveIndex }) {
  const player = useTracePlayer(trace, liveIndex);
  const snap = useMemo(() => snapshot(trace, player.index, state.processes), [trace, player.index, state.processes]);
  const sound = useSonification(snap, player.index);
  return <>
    <Player player={player} trace={trace} liveIndex={liveIndex} sound={sound} />
    <section className="orbit-stage" aria-label="Process orbit: three-dimensional view of every process's scheduling state">
      <Suspense fallback={<p className="loading">Loading the 3D scene…</p>}><ProcessOrbit snap={snap} index={player.index} /></Suspense>
      <Hud snap={snap} trace={trace} processes={state.processes} />
    </section>
    <p className="orbit-note">Drag to orbit the camera and scroll to zoom. Positions come from the C engine's trace, so scrubbing and replay show exactly what the scheduler did at each step. With sound on, each process plays its own note while it holds the CPU.</p>
  </>;
}

export default function MissionControl(props) {
  const { state } = props;
  const [view, setView] = useState('orbit');
  const { trace, index, error, loading } = useTrace(state);

  return <>
    <Intro title="Mission Control" description="Watch the scheduler as a living system: replay any run, scrub through time, and hear how each policy shares the CPU.">
      <div className="segmented" aria-label="Visualization">
        {modes.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
      </div>
    </Intro>
    <SimulationControls {...props} />
    {view === 'orbit' ? <>
      <TraceStatus state={state} error={error} loading={loading} />
      {trace && <Orbit state={state} trace={trace} liveIndex={index} />}
    </> : <div className="mission-single">
      <Suspense fallback={<p className="panel loading">Loading the visualization…</p>}>
        {view === 'three' && <ThreeCpuScene state={state} />}
        {view === 'pixi' && <PixiCircuitCanvas state={state} />}
        {view === 'scope' && <OscilloscopeCanvas state={state} />}
        {view === 'physics' && <PhysicsScheduler state={state} />}
      </Suspense>
    </div>}
  </>;
}
