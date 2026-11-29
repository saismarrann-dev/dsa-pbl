import { useState } from 'react';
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

export function MetricCards({ state }) {
  const cards = [
    ['Simulation time', state.simulationTime, 'CPU time units', 'clock', 'violet'],
    ['Ready processes', state.ready, `of ${state.total} total processes`, 'list', 'cyan'],
    ['Completed', state.completed, `of ${state.total} total processes`, 'check', 'green'],
    ['CPU utilization', `${state.metrics.utilization.toFixed(1)}%`, 'Busy time ÷ elapsed time', 'pulse', 'blue']
  ];
  return <div className="metric-grid">{cards.map(([title, value, detail, icon, color]) =>
    <article className="panel metric" key={title}><span className={`metric-icon ${color}`}><Icon name={icon} /></span>
      <span className="metric-label">{title}</span><strong>{value}</strong><small>{detail}</small></article>)}</div>;
}

const statuses = { INITIAL: 'Ready to run', ACTIVE: 'Running', PAUSED: 'Paused', DONE: 'Complete' };

const presets = {
  mixed: ['Mixed workload', 'Varied arrivals, burst lengths, weights, and an I/O block.'],
  convoy: ['CPU convoy', 'A long encoding job arrives before short interactive jobs. Compare first-response times.'],
  interactive: ['Interactive & I/O', 'Audio, background sync, and delayed network traffic compete for the CPU.'],
  aging: ['Priority aging', 'A low-priority batch task waits while urgent work arrives. Observe its effective priority.']
};

export default function Dashboard({ state, busy, mutate, openDialog, editProcess, setPage }) {
  const [preset, setPreset] = useState('mixed');
  const [pipelineView, setPipelineView] = useState('silicon');
  const running = state.processes.find(p => p.pid === state.runningProcess);
  const candidate = state.processes.find(p => p.pid === nextReady(state));
  const nextEvent = state.structures.future[0];
  const info = readyInfo[state.algorithm];
  const { trace, index } = useTrace(state);
  return <div className="wayfind-page wayfind-overview">
    <div className="overview-banner wayfind-overview-head">
      <Intro title="Simulation" description="Run a workload one CPU step at a time.">
        <button className="button" onClick={() => setPage('performance')}><Icon name="chart" /> Compare policies</button>
      </Intro>
      <span className={`wayfind-run-state ${state.status.toLowerCase()}`}>{statuses[state.status]}</span>
    </div>
    <div className="wayfind-run-strip" aria-label="Live scheduler state">
      <div className="overview-lanes" aria-label="Simulation flow">
        <span><small>Future events</small><strong>{state.structures.future.length}</strong></span>
        <Icon name="right" />
        <span><small>Ready set</small><strong>{state.ready}</strong></span>
        <Icon name="right" />
        <span key={running ? running.pid : 'idle'}>
          <small>CPU</small><strong>{running ? `P${running.pid}` : 'Idle'}</strong>
        </span>
        <Icon name="right" />
        <span><small>Completed</small><strong>{state.completed}/{state.total}</strong></span>
      </div>
    </div>
    <SimulationControls {...{ state, busy, mutate, openDialog }} />
    <div className="toolbar pipeline-toggle-bar">
      <div className="segmented" aria-label="Pipeline view mode">
        <button type="button" aria-pressed={pipelineView === 'silicon'} onClick={() => setPipelineView('silicon')}>Silicon Core</button>
        <button type="button" aria-pressed={pipelineView === 'flow'} onClick={() => setPipelineView('flow')}>Interactive Flow Graph</button>
        <button type="button" aria-pressed={pipelineView === 'states'} onClick={() => setPipelineView('states')}>Process State Model</button>
      </div>
    </div>
    {pipelineView === 'silicon' && <CpuPipeline state={state} running={running} candidate={candidate} nextEvent={nextEvent} />}
    {pipelineView === 'flow' && <OsFlowPipeline state={state} running={running} candidate={candidate} nextEvent={nextEvent} />}
    {pipelineView === 'states' && <section className="panel"><StateDiagram state={state} trace={trace} index={index} compact /></section>}
    {trace && state.total > 0 && <LastStep state={state} trace={trace} index={index} />}
    <MetricCards state={state} />
    <section className="panel workload-preset toolbar" aria-label="Workload presets">
      <div><h2>Workload presets</h2><p>{presets[preset][1]}</p></div>
      <div className="actions">
        <select aria-label="Workload preset" value={preset} onChange={e => setPreset(e.target.value)}>
          {Object.entries(presets).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <button className="button" disabled={busy || state.status === 'ACTIVE'} onClick={() => mutate('/simulation/workload', 'POST', { preset })}>Load preset</button>
        <button className="button subtle" disabled={busy || !state.total || state.status !== 'INITIAL'} onClick={() => mutate('/simulation/clear')}>Clear workload</button>
      </div>
    </section>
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
          <div><dt>Current CPU process</dt><dd>{running ? `P${running.pid} , ${running.name}` : 'Idle'}</dd></div>
          <div><dt>Next ready candidate</dt><dd>{candidate ? `P${candidate.pid} , ${candidate.name}` : '—'}</dd></div>
          <div><dt>Next arrival / wake-up</dt><dd>{nextEvent ? `P${nextEvent.pid} at t=${nextEvent.key}` : '—'}</dd></div>
          <div><dt>Context switches</dt><dd className="numeric">{state.metrics.switches}</dd></div>
          <div><dt>Switch overhead</dt><dd className="numeric">{state.metrics.overhead} units{state.switching ? ' · switching now' : ''}</dd></div>
        </dl>
      </section>
    </div>
    <ProcessTable processes={state.processes} editable={state.status === 'INITIAL'} busy={busy}
      edit={editProcess} remove={pid => mutate(`/processes/${pid}`, 'DELETE')} />
  </div>;
}
