import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { loadDirector } from '../lib/theatreDirector.js';
import { Intro, SimulationControls } from './Dashboard.jsx';
import Icon from '../components/Icon.jsx';
import { describe, useTrace } from '../lib/trace.js';
import { snapshot, useTracePlayer } from '../lib/tracePlayer.js';
import { useSonification } from '../lib/sonify.js';
import { eventKinds } from '../components/EventLog.jsx';
import { TraceStatus } from './Lifecycle.jsx';
import { useReducedMotion } from 'motion/react';
import { Bubble, Fly, policyPoster, staggered } from '../site/kit.jsx';

const ProcessOrbit = lazy(() => import('../visualizers/ProcessOrbit.jsx'));
const WaitSkyline = lazy(() => import('../visualizers/WaitSkyline.jsx'));
const RailNetwork = lazy(() => import('../visualizers/RailNetwork.jsx'));
const ThreeCpuScene = lazy(() => import('../visualizers/ThreeCpuScene.jsx'));
const PixiCircuitCanvas = lazy(() => import('../visualizers/PixiCircuitCanvas.jsx'));
const OscilloscopeCanvas = lazy(() => import('../visualizers/OscilloscopeCanvas.jsx'));
const PhysicsScheduler = lazy(() => import('../visualizers/PhysicsScheduler.jsx'));

const traceViews = new Set(['orbit', 'skyline', 'rail']);
const replayModes = [['orbit', 'Process orbit'], ['skyline', 'Waiting skyline'], ['rail', 'Rail network']];
/* What each replay view shows, for its picker card and its stage title. */
const replayInfo = {
  orbit: { tone: 'cobalt', grey: 'around the CPU core.', blurb: 'Ready processes circle the core in dispatch order. The inner ring runs next.' },
  skyline: { tone: 'orange', grey: 'of time spent waiting.', blurb: 'Every unit spent waiting raises a tower, so starvation shows up as a skyscraper.' },
  rail: { tone: 'lime', grey: 'of process states.', blurb: 'Each process is a train that moves exactly when the engine reports an event.' }
};

/* Small line drawings for the replay cards. */
function ViewArt({ id }) {
  if (id === 'orbit') return <svg viewBox="0 0 120 120" aria-hidden="true" className="mc-art">
    <ellipse cx="60" cy="62" rx="52" ry="20" /><ellipse cx="60" cy="62" rx="36" ry="13" /><circle cx="60" cy="60" r="13" className="mc-art-fill" />
    <circle cx="20" cy="70" r="6" className="mc-art-dot" /><circle cx="94" cy="56" r="4.5" className="mc-art-dot" /><circle cx="78" cy="74" r="3.5" className="mc-art-dot" />
  </svg>;
  if (id === 'skyline') return <svg viewBox="0 0 120 120" aria-hidden="true" className="mc-art">
    {[[10, 70], [28, 44], [46, 86], [64, 22], [82, 58], [100, 76]].map(([x, h]) => <rect key={x} x={x} y={104 - h} width="13" height={h} rx="2" className="mc-art-fill" />)}
    <line x1="4" y1="106" x2="116" y2="106" />
  </svg>;
  return <svg viewBox="0 0 120 120" aria-hidden="true" className="mc-art">
    <path d="M8 64 H112" /><path d="M40 64 C40 24, 84 24, 84 64" /><path d="M64 64 V104" />
    <rect x="14" y="56" width="20" height="16" rx="4" className="mc-art-fill" /><rect x="70" y="56" width="20" height="16" rx="4" className="mc-art-dot" />
    <circle cx="64" cy="104" r="6" className="mc-art-dot" />
  </svg>;
}
const modes = [
  ['three', 'CPU die'],
  ['pixi', 'Particle bus'],
  ['scope', 'Oscilloscope'],
  ['physics', 'Physics']
];

function Player({ player, trace, liveIndex, sound }) {
  const t = trace.steps[player.index].t;
  const projected = player.index > liveIndex;
  return <section className="player mc-player" aria-label="Trace playback">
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

const notes = {
  orbit: "Drag to orbit the camera and scroll to zoom. Ready processes circle the core in the engine's dispatch order: the inner ring runs next.",
  skyline: 'Each street is one process and time runs left to right. Coloured road = running, amber columns = waiting (taller the longer the wait goes on), red slab = blocked on I/O. Ghosted blocks are the projected rest of the run. Drag to look around.',
  rail: 'Each train is a process. Trains move along a line exactly when the engine reports that event, and the ready platform is ordered by dispatch rank, so the front train runs next.'
};

function SkylineHud({ snap, trace }) {
  const now = snap.step.t;
  const waited = trace.lanes.map(lane => ({
    pid: lane.pid,
    wait: lane.spans.filter(s => s.state === 'READY' || s.state === 'SWITCH')
      .reduce((sum, s) => sum + Math.max(0, Math.min(s.end, now) - s.start), 0)
  })).sort((a, b) => b.wait - a.wait);
  return <>
    <div className="hud hud-top"><strong>{trace.algorithm === 'PRIORITY' ? 'Priority' : trace.algorithm} · t = {now}</strong>
      <span>Waiting so far: {waited.map(w => `P${w.pid} ${w.wait}`).join(', ')}</span></div>
    <dl className="hud hud-legend">
      <div><dt>Coloured road</dt><dd>Running on the CPU</dd></div>
      <div><dt>Amber tower</dt><dd>Waiting; height = wait streak</dd></div>
      <div><dt>Red slab</dt><dd>Blocked on I/O</dd></div>
      <div><dt>Grey block</dt><dd>Context-switch overhead</dd></div>
      <div><dt>Lime plane</dt><dd>Playhead (now)</dd></div>
    </dl>
  </>;
}

function CameraBar({ cinematic, editing, busy, onCinematic, onEdit }) {
  return <div className="camera-bar">
    <label className="check-toggle"><input type="checkbox" checked={cinematic} disabled={busy} onChange={onCinematic} /> Cinematic camera</label>
    <button type="button" className="button subtle" disabled={busy} aria-pressed={editing} onClick={onEdit}>{editing ? 'Close shot editor' : 'Edit shots'}</button>
    <span>{cinematic
      ? 'The camera cuts to the core on each dispatch, pans to the I/O belt on blocks and wake-ups, and tilts to the halo when a process exits. Shots are Theatre.js objects; Edit shots opens Theatre Studio to reframe them.'
      : 'Turn on the cinematic camera to let engine events direct the shots.'}</span>
  </div>;
}

function TraceView({ view, state, trace, liveIndex }) {
  const player = useTracePlayer(trace, liveIndex);
  const [cinematic, setCinematic] = useState(false);
  const [editing, setEditing] = useState(false);
  const [director, setDirector] = useState(null);
  const [loadingDirector, setLoadingDirector] = useState(false);
  useEffect(() => () => director?.showEditor(false), [director]);
  useEffect(() => { if (view !== 'orbit' && editing) { director?.showEditor(false); setEditing(false); } }, [view, editing, director]);
  async function ensureDirector() {
    if (director) return director;
    setLoadingDirector(true);
    try { const loaded = await loadDirector(); setDirector(loaded); return loaded; } finally { setLoadingDirector(false); }
  }
  async function toggleCinematic() {
    if (cinematic) { setCinematic(false); return; }
    await ensureDirector();
    setCinematic(true);
  }
  async function toggleEditing() {
    const loaded = await ensureDirector();
    loaded.showEditor(!editing);
    if (!editing) setCinematic(true);
    setEditing(!editing);
  }
  const snap = useMemo(() => snapshot(trace, player.index, state.processes), [trace, player.index, state.processes]);
  const sound = useSonification(snap, player.index);
  const stepMs = player.follow ? 280 : 850 / player.speed;
  const still = useReducedMotion();
  const label = replayModes.find(([id]) => id === view)[1];
  const info = replayInfo[view];
  const now = trace.steps[player.index].t;
  const end = trace.steps.at(-1).t;
  const art = policyPoster(trace.algorithm);
  return <section className={`mc-stage mc-stage-${view}`} aria-labelledby="mc-stage-title">
    <Fly className="mc-stage-card" still={still} from={{ y: 110, opacity: 0 }} offset={['start 1', 'start 0.7']}>
      <header className="mc-stage-top">
        <div className="mc-stage-title">
          <p className="mc-eyebrow">Replay · {trace.algorithm === 'PRIORITY' ? 'Priority' : trace.algorithm}</p>
          <h2 id="mc-stage-title">{label} <span>{info.grey}</span></h2>
        </div>
        <div className="mc-clock" aria-hidden="true">
          <span>t =</span><strong>{now}</strong>
          <small>of {end}{player.index > liveIndex ? ', projected' : ''}</small>
        </div>
        {art && <Fly as="img" className="mc-stage-poster" src={art} alt="" draggable="false" still={still}
          from={{ rotateY: -80, rotate: 18, x: 60, opacity: 0 }} offset={['start 0.95', 'start 0.55']} />}
      </header>
      {view === 'orbit' && <CameraBar cinematic={cinematic} editing={editing} busy={loadingDirector} onCinematic={toggleCinematic} onEdit={toggleEditing} />}
      {view === 'rail' ? <div className="rail-stage mc-screen mc-screen-light" role="group" aria-label="Rail network of process states">
        <Suspense fallback={<p className="loading">Loading the rail map…</p>}><RailNetwork snap={snap} index={player.index} stepMs={stepMs} /></Suspense>
        <ul className="rail-events" aria-live="polite">
          {snap.events.length ? snap.events.map((e, i) => <li key={`${snap.step.t}-${i}`}>
            <span className={`event-kind ${e.kind.toLowerCase()}`}>{eventKinds[e.kind]}</span>{describe(e, trace, state.processes)}</li>)
            : <li className="quiet">{snap.step.ran ? `P${snap.step.ran} runs one more unit.` : 'Waiting for the next step.'}</li>}
        </ul>
      </div> : <div className="orbit-stage mc-screen" role="group" aria-label={view === 'orbit' ? 'Process orbit: three-dimensional view of every process state' : 'Waiting skyline: three-dimensional view of waiting time per process'}>
        <Suspense fallback={<p className="loading">Loading the 3D scene…</p>}>
          {view === 'orbit' ? <ProcessOrbit snap={snap} index={player.index} director={cinematic ? director : null} /> : <WaitSkyline trace={trace} index={player.index} processes={state.processes} />}
        </Suspense>
        {view === 'orbit' ? <Hud snap={snap} trace={trace} processes={state.processes} /> : <SkylineHud snap={snap} trace={trace} />}
      </div>}
      <Player player={player} trace={trace} liveIndex={liveIndex} sound={sound} />
    </Fly>
    <p className="orbit-note">{notes[view]} Everything is drawn from the C engine's trace, so scrubbing and replay show exactly what the scheduler did. With sound on, each process plays its own note while it holds the CPU.</p>
  </section>;
}

export default function MissionControl(props) {
  const { state } = props;
  const [view, setView] = useState('orbit');
  const { trace, index, error, loading } = useTrace(state);
  const still = useReducedMotion();

  return <>
    <Intro title="Mission Control" description="Watch the scheduler as a living system: replay any run, scrub through time, and hear how each policy shares the CPU." />
    <section className="mc-views site-3d" aria-labelledby="mc-views-title">
      <div className="mc-head">
        <h2 id="mc-views-title">Pick a stage. <span>Replay it or watch it live.</span></h2>
        <p>Replay views read the engine’s full trace, so you can scrub back and forth. Live views follow the clock as it runs.</p>
      </div>
      <div className="mission-modes">
        <div className="mc-replay" role="group" aria-label="Replay views, driven by the engine trace">
          {replayModes.map(([id, label], i) => <Fly as="button" key={id} type="button" still={still} offset={staggered(i, 0.04, 1, 0.72)}
            from={{ y: 120, rotateX: 55, rotate: (i - 1) * 5, opacity: 0 }}
            className={`mc-view-card mc-tone-${replayInfo[id].tone}`} aria-pressed={view === id} onClick={() => setView(id)}>
            <span className="mc-view-num" aria-hidden="true">0{i + 1}</span>
            <ViewArt id={id} />
            <strong>{label}</strong>
            <small>{replayInfo[id].blurb}</small>
            {view === id && <Bubble tone="dark" className="mc-on-stage">on stage</Bubble>}
          </Fly>)}
        </div>
        <div className="segmented live-modes" role="group" aria-label="Live views">
          <span>Live views</span>
          {modes.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
        </div>
      </div>
    </section>
    <SimulationControls {...props} />
    {traceViews.has(view) ? <>
      <TraceStatus state={state} error={error} loading={loading} />
      {trace && <TraceView view={view} state={state} trace={trace} liveIndex={index} />}
    </> : <div className="mission-single mc-live-stage">
      <Suspense fallback={<p className="panel loading">Loading the visualization…</p>}>
        {view === 'three' && <ThreeCpuScene state={state} />}
        {view === 'pixi' && <PixiCircuitCanvas state={state} />}
        {view === 'scope' && <OscilloscopeCanvas state={state} />}
        {view === 'physics' && <PhysicsScheduler state={state} />}
      </Suspense>
    </div>}
  </>;
}
