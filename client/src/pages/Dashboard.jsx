import { useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { Fly, poster, staggered, tile } from '../site/kit.jsx';
import Icon from '../components/Icon.jsx';
import ProcessTable from '../components/ProcessTable.jsx';
import ReadyStructure, { nextReady, readyInfo } from '../visualizers/ReadyStructure.jsx';
import CpuPipeline from '../visualizers/CpuPipeline.jsx';
import OsFlowPipeline from '../visualizers/OsFlowPipeline.jsx';
import StateDiagram from '../visualizers/StateDiagram.jsx';
import { LastStep } from '../components/EventLog.jsx';
import { useTrace } from '../lib/trace.js';

export const algorithms = { CFS: 'CFS-inspired', FCFS: 'First Come, First Served', RR: 'Round Robin', SJF: 'Shortest Job First', PRIORITY: 'Priority with Aging', MLFQ: 'Multilevel Feedback Queue' };
const sliced = algorithm => ['RR', 'CFS', 'MLFQ'].includes(algorithm);

export function Intro({ title, description, children }) {
  return <div className="intro"><div><h1>{title}</h1><p>{description}</p></div>{children && <div className="actions">{children}</div>}</div>;
}

export function SimulationControls({ state, mutate, busy, openDialog }) {
  const fresh = state.status === 'INITIAL';
  const active = state.status === 'ACTIVE';
  const paused = state.status === 'PAUSED';
  const action = name => mutate(`/simulation/${name}`);
  const configure = (algorithm, quantum, switchCost = state.switchCost) => mutate('/simulation/algorithm', 'POST', { algorithm, quantum, switchCost });
  return <section className="panel controls" aria-label="Simulation controls">
    <div className="toolbar">
      <div className="actions algorithm-fields">
        <label>Algorithm<select value={state.algorithm} disabled={!fresh || busy} onChange={e => configure(e.target.value, state.quantum)}>
          {Object.entries(algorithms).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <div className="quantum-field"><label htmlFor="quantum">Time quantum</label><form className="quantum" key={`${state.algorithm}:${state.quantum}`}
          onSubmit={event => { event.preventDefault(); configure(state.algorithm, Number(new FormData(event.currentTarget).get('quantum'))); }}>
          <input id="quantum" type="number" name="quantum" min="1" max="64" defaultValue={state.quantum}
            disabled={!fresh || busy || !sliced(state.algorithm)} required />
          <button type="submit" className="icon-button" aria-label="Apply time quantum" disabled={!fresh || busy || !sliced(state.algorithm)}><Icon name="check" size={15} /></button>
        </form></div>
        <label title="CPU time each context switch spends saving and restoring registers, during which no process runs">Switch cost
          <select value={state.switchCost} disabled={!fresh || busy} onChange={e => configure(state.algorithm, state.quantum, Number(e.target.value))}>
            {[0, 1, 2, 3, 4, 6, 8].map(cost => <option key={cost} value={cost}>{cost === 0 ? 'Free (0)' : `${cost} unit${cost > 1 ? 's' : ''}`}</option>)}
          </select></label>
      </div>
      <div className="actions">
        {openDialog && <button className="button" disabled={!fresh || busy} onClick={openDialog}><Icon name="plus" /> Add process</button>}
        <button className="button subtle" disabled={busy || fresh} onClick={() => action('reset')}><Icon name="reset" /> Reset</button>
        <button className="button" disabled={busy || active || !state.canStepBack} onClick={() => action('back')}><Icon name="left" /> Step back</button>
        <button className="button" disabled={busy || !state.total || (!fresh && !paused)} onClick={() => action('step')}><Icon name="step" /> Step forward</button>
        <button className="button primary" disabled={busy || !state.total || state.status === 'DONE'}
          onClick={() => action(active ? 'pause' : paused ? 'resume' : 'start')}>
          <Icon name={active ? 'pause' : 'play'} />{active ? 'Pause' : paused ? 'Resume' : 'Start'}
        </button>
      </div>
    </div>
  </section>;
}

export function MetricCards({ state, still }) {
  const cards = [
    ['Ready to run', state.ready, `of ${state.total} processes waiting for the CPU`, 'cobalt', 2],
    ['Finished', `${state.completed}/${state.total}`, 'processes that reached Exit', 'lime', 9],
    ['CPU utilization', `${state.metrics.utilization.toFixed(1)}%`, 'busy time ÷ elapsed time', 'pink', 17],
    ['Context switches', state.metrics.switches, `${state.metrics.overhead} units spent switching`, 'yellow', 6]
  ];
  return <div className="metric-grid ov-metrics is-in">{cards.map(([title, value, detail, tone, art], i) =>
    <Fly as="article" key={title} className={`ov-metric ov-${tone}`} still={still} offset={staggered(i, 0.03, 1, 0.75)}
      from={{ y: 80, rotateX: 50, z: -120, opacity: 0 }}>
      <img src={tile(art)} alt="" />
      <span>{title}</span><strong>{value}</strong><small>{detail}</small>
    </Fly>)}</div>;
}

const statuses = { INITIAL: 'Ready to run', ACTIVE: 'Running', PAUSED: 'Paused', DONE: 'Complete' };

const presets = {
  mixed: ['Mixed workload', 'Varied arrivals, burst lengths, weights, and an I/O block.', 'cobalt', 'dashboard'],
  convoy: ['CPU convoy', 'A long encoding job arrives before short interactive jobs. Compare first-response times.', 'orange', 'timeline'],
  interactive: ['Interactive & I/O', 'Audio, background sync, and delayed network traffic compete for the CPU.', 'pink', 'lifecycle'],
  aging: ['Priority aging', 'A low-priority batch task waits while urgent work arrives. Observe its effective priority.', 'purple', 'performance']
};

/* The four things worth knowing at any tick, as big cards: the clock, the CPU, who is next, what arrives next. */
function NowBand({ state, running, candidate, nextEvent, setPage, still }) {
  const cards = [
    <div key="clock" className="ov-now ov-now-clock">
      <span className="ov-now-label">Clock</span>
      <strong>t = {String(state.simulationTime).padStart(2, '0')}</strong>
      <span className={`ov-status ov-status-${state.status.toLowerCase()}`}><i />{statuses[state.status]}</span>
      <button type="button" className="ov-link" onClick={() => setPage('performance')}><Icon name="chart" size={15} />Compare policies</button>
    </div>,
    <div key="cpu" className="ov-now ov-now-cpu">
      <span className="ov-now-label">On the CPU</span>
      <strong>{running ? `P${running.pid}` : state.switching ? 'Switch' : 'Idle'}</strong>
      <span>{running ? `${running.name}, ${running.remaining} left` : state.switching ? 'Saving and restoring registers.' : 'No process holds the CPU.'}</span>
    </div>,
    <div key="next" className="ov-now ov-now-next">
      <span className="ov-now-label">Next to run</span>
      <strong>{candidate ? `P${candidate.pid}` : 'None'}</strong>
      <span>{candidate ? candidate.name : 'Nothing is waiting in the ready set.'}</span>
    </div>,
    <div key="arrival" className="ov-now ov-now-arrival">
      <span className="ov-now-label">Next arrival or wake-up</span>
      <strong>{nextEvent ? `P${nextEvent.pid}` : 'None'}</strong>
      <span>{nextEvent ? `at t = ${nextEvent.key}` : 'No future events are queued.'}</span>
    </div>
  ];
  return <div className="ov-now-band is-in" aria-live="polite">
    {cards.map((card, i) => <Fly key={i} still={still} offset={staggered(i, 0.03, 1, 0.8)} from={{ y: 70, rotateY: -30, rotateX: 20, z: -150, opacity: 0 }}>{card}</Fly>)}
  </div>;
}

function SectionTitle({ title, grey, children }) {
  return <div className="ov-section-title"><h2>{title} <span>{grey}</span></h2>{children}</div>;
}

export default function Dashboard({ state, busy, mutate, openDialog, editProcess, setPage }) {
  const still = useReducedMotion();
  const [preset, setPreset] = useState('mixed');
  const [pipelineView, setPipelineView] = useState('silicon');
  const running = state.processes.find(p => p.pid === state.runningProcess);
  const candidate = state.processes.find(p => p.pid === nextReady(state));
  const nextEvent = state.structures.future[0];
  const info = readyInfo[state.algorithm];
  const { trace, index } = useTrace(state);
  return <div className="overview-page">
    <NowBand {...{ state, running, candidate, nextEvent, setPage, still }} />
    <SimulationControls {...{ state, busy, mutate, openDialog }} />

    <SectionTitle title="Inside the CPU." grey="Pick a view.">
      <div className="segmented" role="group" aria-label="Pipeline view mode">
        <button type="button" aria-pressed={pipelineView === 'silicon'} onClick={() => setPipelineView('silicon')}>CPU pipeline</button>
        <button type="button" aria-pressed={pipelineView === 'flow'} onClick={() => setPipelineView('flow')}>Flow graph</button>
        <button type="button" aria-pressed={pipelineView === 'states'} onClick={() => setPipelineView('states')}>Process states</button>
      </div>
    </SectionTitle>
    {pipelineView === 'silicon' && <CpuPipeline state={state} running={running} candidate={candidate} nextEvent={nextEvent} />}
    {pipelineView === 'flow' && <OsFlowPipeline state={state} running={running} candidate={candidate} nextEvent={nextEvent} />}
    {pipelineView === 'states' && <section className="panel"><StateDiagram state={state} trace={trace} index={index} compact /></section>}
    {trace && state.total > 0 && <LastStep state={state} trace={trace} index={index} />}
    <MetricCards state={state} still={still} />

    <SectionTitle title="Load a workload." grey="Four ready-made scenarios." />
    <section className="ov-presets" aria-label="Workload presets">
      <div className="ov-preset-cards" role="group" aria-label="Workload preset">
        {Object.entries(presets).map(([id, [name, text, tone, art]], i) =>
          <Fly key={id} still={still} offset={staggered(i, 0.03, 1, 0.75)} from={{ y: 60, rotateY: 40, z: -160, opacity: 0 }}>
            <button type="button" className={`ov-preset ov-${tone}`} aria-pressed={preset === id} onClick={() => setPreset(id)}>
              <img src={poster(art)} alt="" /><strong>{name}</strong><span>{text}</span>
            </button>
          </Fly>)}
      </div>
      <div className="ov-preset-actions">
        <p>Selected: <b>{presets[preset][0]}</b>. Loading replaces the current workload.</p>
        <button className="button primary" disabled={busy || state.status === 'ACTIVE'} onClick={() => mutate('/simulation/workload', 'POST', { preset })}>Load preset</button>
        <button className="button subtle" disabled={busy || !state.total || state.status !== 'INITIAL'} onClick={() => mutate('/simulation/clear')}>Clear workload</button>
      </div>
    </section>

    <SectionTitle title="The ready set." grey={`${info.title}, live.`} />
    <div className="overview-grid">
      <section className="panel">
        <div className="panel-heading toolbar">
          <div><h2>{info.title}</h2><p>{info.rule}</p></div>
          <button className="button subtle" onClick={() => setPage('tree')}>Inspect scheduler <Icon name="arrow" size={15} /></button>
        </div>
        <ReadyStructure state={state} />
      </section>
      <section className="panel run-panel">
        <div className="panel-heading"><h2>Scheduler activity</h2><p>{algorithms[state.algorithm]}</p></div>
        <dl className="activity-stats">
          <div><dt>Run status</dt><dd><span className={`tag ${state.status.toLowerCase()}`}><i />{statuses[state.status]}</span></dd></div>
          <div><dt>Current CPU process</dt><dd>{running ? `P${running.pid}, ${running.name}` : 'Idle'}</dd></div>
          <div><dt>Next ready candidate</dt><dd>{candidate ? `P${candidate.pid}, ${candidate.name}` : '—'}</dd></div>
          <div><dt>Next arrival or wake-up</dt><dd>{nextEvent ? `P${nextEvent.pid} at t = ${nextEvent.key}` : '—'}</dd></div>
          <div><dt>Context switches</dt><dd className="numeric">{state.metrics.switches}</dd></div>
          <div><dt>Switch overhead</dt><dd className="numeric">{state.metrics.overhead} units{state.switching ? ', switching now' : ''}</dd></div>
        </dl>
      </section>
    </div>

    <SectionTitle title="Every process." grey="Edit them before you start." />
    <ProcessTable processes={state.processes} editable={state.status === 'INITIAL'} busy={busy}
      edit={editProcess} remove={pid => mutate(`/processes/${pid}`, 'DELETE')} />
  </div>;
}
