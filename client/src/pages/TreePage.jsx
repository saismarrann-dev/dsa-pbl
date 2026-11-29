import Icon from '../components/Icon.jsx';
import ReadyStructure, { nextReady, readyInfo } from '../visualizers/ReadyStructure.jsx';
import { Intro, SimulationControls } from './Dashboard.jsx';
import DecisionExplainer from '../components/DecisionExplainer.jsx';

export default function TreePage(props) {
  const { state } = props;
  const { algorithm, structures } = state;
  const info = readyInfo[algorithm];
  const next = nextReady(state);
  const tree = algorithm === 'CFS';
  const properties = {
    CFS: [['Tree height', state.treeHeight], ['Root', state.tree.root ? `P${state.tree.root}` : '—'],
      ['Insertions', structures.counts.tree.insert], ['Deletions', structures.counts.tree.delete], ['Rotations', structures.counts.tree.rotate]],
    SJF: [['Insertions', structures.counts.heap.insert], ['Extractions', structures.counts.heap.extract], ['Key comparisons', structures.counts.heap.compare]],
    FCFS: [['Enqueues', structures.counts.queue.enqueue], ['Dequeues', structures.counts.queue.dequeue]],
    RR: [['Enqueues', structures.counts.circular.enqueue], ['Dequeues', structures.counts.circular.dequeue], ['Capacity', structures.circular.capacity]],
    MLFQ: [['Demotions', structures.counts.mlfq.demote], ['Higher-queue preemptions', structures.counts.mlfq.preempt],
      ['Priority boosts', structures.counts.mlfq.boost], ['Next boost', `t=${structures.mlfq.nextBoost}`]],
    PRIORITY: [['Aging interval', `${state.priorityInterval} CPU units`], ['Ready-set members', state.priorityQueue.length]]
  }[algorithm];
  return <div className="wayfind-page wayfind-inspector">
    <div className="wayfind-inspector-head">
      <Intro title="Scheduler inspector" description="See which process the current policy will pick next and how its ready structure works." />
      <span className="wayfind-policy-name">{info.title}</span>
    </div>
    <SimulationControls {...props} />
    <div className="overview-grid tree-page-grid wayfind-inspector-grid">
      <section className="panel">
        <div className="panel-heading toolbar"><div><h2>{info.title}</h2><p>{info.rule}</p></div>
          {tree && <span className={`tag ${state.treeValid ? 'completed' : 'blocked'}`}><Icon name="shield" size={14} />{state.treeValid ? 'Invariants valid' : 'Invalid tree'}</span>}
        </div>
        <ReadyStructure state={state} replay />
      </section>
      <aside className="panel run-panel wayfind-policy-panel">
        <div className="panel-heading"><h2>Dispatch policy</h2><p>{info.detail}</p></div>
        <dl className="activity-stats">
          {[['Next ready candidate', next ? `P${next}` : '—'], ...properties].map(([key, value]) =>
            <div key={key}><dt>{key}</dt><dd className="numeric">{value}</dd></div>)}
        </dl>
        {tree && <p className="inspector-note">Use the replay controls to step through rotations, recoloring, insertion, and deletion.</p>}
      </aside>
    </div>
    <DecisionExplainer state={state} />
  </div>;
}
