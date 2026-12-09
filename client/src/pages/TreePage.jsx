import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Icon from '../components/Icon.jsx';
import ReadyStructure, { nextReady, readyInfo } from '../visualizers/ReadyStructure.jsx';
import { Intro, SimulationControls } from './Dashboard.jsx';
import DecisionExplainer from '../components/DecisionExplainer.jsx';
import { Fly, policyPoster, staggered } from '../site/kit.jsx';

/* Card colour and ink for each policy, matching its poster. */
const policyTones = { FCFS: ['#ffd400', '#111'], SJF: ['#c8f26b', '#111'], RR: ['#ff6a1f', '#111'], CFS: ['#2733ff', '#fff'], PRIORITY: ['#ff9bd2', '#111'], MLFQ: ['#8a2be2', '#fff'] };

export default function TreePage(props) {
  const { state } = props;
  const { algorithm, structures } = state;
  const still = useReducedMotion();
  const info = readyInfo[algorithm];
  const next = nextReady(state);
  const nextProcess = next ? state.processes.find(p => p.pid === next) : null;
  const tree = algorithm === 'CFS';
  const policyName = algorithm === 'PRIORITY' ? 'Priority with Aging' : algorithm;
  const [bg, ink] = policyTones[algorithm] ?? ['#2733ff', '#fff'];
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

  return <div className="inspector-page tp" style={{ '--tp-bg': bg, '--tp-ink': ink }}>
    <Intro title="Scheduler inspector" description={`See which process ${policyName} will pick next, and how its ${info.title.toLowerCase()} orders the ready set.`} />
    <SimulationControls {...props} />

    <div className="tp-top">
      <Fly as="section" className="tp-next" aria-labelledby="tp-next-label" still={still} offset={['start 1', 'start 0.62']}
        from={{ rotateY: -26, rotateX: 16, x: -90, y: 80, z: -180, opacity: 0 }}>
        <div className="tp-next-text">
          <p className="tp-next-label" id="tp-next-label">Next from the ready set</p>
          <div className="tp-next-flip" aria-live="polite">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.strong key={next ?? 'none'} className={`tp-next-pid${next ? '' : ' is-empty'}`}
                initial={still ? false : { rotateX: -90, y: 30, opacity: 0 }} animate={{ rotateX: 0, y: 0, opacity: 1 }}
                exit={still ? undefined : { rotateX: 90, y: -30, opacity: 0 }} transition={{ duration: 0.28 }}>
                {next ? `P${next}` : 'None'}
              </motion.strong>
            </AnimatePresence>
          </div>
          <p className="tp-next-name">{nextProcess ? nextProcess.name : 'Nothing is waiting for the CPU.'}</p>
          <p className="tp-next-rule"><b>{policyName}: {info.rule.toLowerCase()}.</b> {info.detail}</p>
        </div>
        <img className="tp-next-poster" src={policyPoster(algorithm)} alt="" draggable="false" />
      </Fly>

      <dl className="tp-stats" aria-label={`${info.title} counters`}>
        {properties.map(([key, value], i) =>
          <Fly key={key} className="tp-stat" still={still} offset={staggered(i, 0.04, 1, 0.66)}
            from={{ rotateX: 55, rotateY: i % 2 ? -14 : 14, y: 70, z: -140, opacity: 0 }}>
            <dt>{key}</dt><dd className="numeric">{value}</dd>
          </Fly>)}
      </dl>
    </div>

    <section className="panel tp-structure" aria-labelledby="tp-structure-title">
      <div className="panel-heading toolbar">
        <div><p className="tp-kicker">The ready set, as the engine stores it</p><h2 id="tp-structure-title">{info.title}</h2><p>{info.rule}</p></div>
        {tree && <span className={`tag tp-valid ${state.treeValid ? 'completed' : 'blocked'}`}><Icon name="shield" size={14} />{state.treeValid ? 'Invariants valid' : 'Invalid tree'}</span>}
      </div>
      <ReadyStructure state={state} replay />
      {tree && <p className="inspector-note tp-note">Use the replay controls to step through rotations, recoloring, insertion and deletion.</p>}
    </section>

    <DecisionExplainer state={state} />
  </div>;
}
