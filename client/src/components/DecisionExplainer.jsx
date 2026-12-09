import { rankLabel, ruleFor } from '../lib/trace.js';
import { policyPoster } from '../site/kit.jsx';

export const policyFacts = {
  FCFS: { preemptive: 'No — runs each CPU phase to completion or I/O', key: 'Order of entry to the ready queue', select: 'O(1) dequeue',
    starvation: 'None, but short jobs suffer the convoy effect behind long ones', good: 'Simple batch work with similar burst lengths',
    lesson: 'Average waiting time depends heavily on arrival order. Try the CPU convoy preset.' },
  SJF: { preemptive: 'No — decides only when the CPU becomes free', key: 'Shortest remaining CPU burst', select: 'O(log n) heap extract',
    starvation: 'Possible: a stream of short jobs can postpone a long one indefinitely', good: 'Minimising average waiting time when bursts are known',
    lesson: 'Provably optimal average waiting time among non-preemptive policies, but real kernels must predict bursts (e.g. exponential averaging).' },
  RR: { preemptive: 'Yes — after each time quantum', key: 'Front of a FIFO ring buffer', select: 'O(1) dequeue',
    starvation: 'None: each ready process waits at most (n − 1) × quantum', good: 'Interactive time-sharing with predictable response',
    lesson: 'A huge quantum degenerates into FCFS; a tiny one wastes time on context switches. Raise the switch cost to see the price.' },
  CFS: { preemptive: 'Yes — at the slice boundary', key: 'Lowest virtual runtime (vruntime += Δ × 1024 ÷ weight)', select: 'O(log n) red-black tree minimum',
    starvation: 'None: a waiting task’s vruntime stays put while others’ grows', good: 'Proportional fair sharing weighted by niceness',
    lesson: 'CPU share is proportional to weight. Newly woken tasks start at the vruntime floor so they cannot hoard the CPU.' },
  PRIORITY: { preemptive: 'No — decides only when the CPU becomes free', key: 'Effective priority = base − ⌊ready wait ÷ 5⌋', select: 'O(n) scan of the ready set',
    starvation: 'Prevented by aging: waiting steadily lowers the effective number', good: 'Systems with urgent and background classes of work',
    lesson: 'Without aging a low-priority task can starve forever. Load the Priority aging preset and watch its effective value fall.' },
  MLFQ: { preemptive: 'Yes — at slice expiry, and whenever a higher queue has work', key: 'Highest non-empty queue, FIFO within it (slices q, 2q, 4q)', select: 'O(1) per level',
    starvation: 'Prevented by a priority boost to the top queue every 40 units', good: 'Mixed interactive and batch work without knowing burst lengths',
    lesson: 'MLFQ learns from behaviour: jobs that use whole slices sink, short or I/O-bound jobs stay on top. It approximates SJF without needing to know the bursts.' }
};

/* Explains the next scheduling decision using the ready set exactly as the C engine ranks it. */
export default function DecisionExplainer({ state }) {
  const facts = policyFacts[state.algorithm];
  const rule = ruleFor(state.algorithm);
  const ranked = state.ranking;
  const names = new Map(state.processes.map(p => [p.pid, p.name]));
  const running = state.processes.find(p => p.pid === state.runningProcess);
  const preemptive = ['RR', 'CFS', 'MLFQ'].includes(state.algorithm);

  return <div className="explainer-grid">
    <section className="panel">
      <div className="panel-heading"><h2>Why this process next?</h2>
        <p>{running
          ? `P${running.pid} holds the CPU. ${state.algorithm === 'MLFQ' ? 'When its slice ends, it blocks, or a higher queue gets work' : preemptive ? 'When its slice ends or it blocks' : 'When it finishes this CPU phase or blocks'}, the engine dispatches the top of this ranking by ${rule.key}:`
          : `The engine ranks the ready set by ${rule.key}; ties go to the ${rule.tie}.`}</p></div>
      {!ranked.length ? <p className="empty">The ready set is empty, so there is no decision to make.</p> :
        <div className="table-scroll"><table className="rank-table">
          <thead><tr><th scope="col">Rank</th><th scope="col">Process</th><th scope="col">Key: {rule.key}</th><th scope="col">Verdict</th></tr></thead>
          <tbody>{ranked.map((row, i) => <tr key={row.pid} className={i === 0 ? 'chosen' : ''}>
            <td className="numeric rank-cell">{i + 1}</td>
            <td><span className="process-cell"><code>P{row.pid}</code>{names.get(row.pid)}</span></td>
            <td className="numeric">{rankLabel(state.algorithm, row, i)}</td>
            <td>{i === 0 ? <span className="tag completed">Next to run</span>
              : row.tied ? `Ties on key; loses on ${rule.tie}` : `Waits: ${rule.short} is P${ranked[0].pid}`}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>
    <section className="panel cheat-sheet">
      <div className="panel-heading cheat-head">
        <img src={policyPoster(state.algorithm)} alt="" draggable="false" />
        <div><h2>Policy at a glance</h2><p>{state.algorithm === 'PRIORITY' ? 'Priority with Aging' : state.algorithm}</p></div>
      </div>
      <dl>
        <div><dt>Preemptive?</dt><dd>{facts.preemptive}</dd></div>
        <div><dt>Selection key</dt><dd>{facts.key}</dd></div>
        <div><dt>Pick cost</dt><dd>{facts.select}</dd></div>
        <div><dt>Starvation</dt><dd>{facts.starvation}</dd></div>
        <div><dt>Best suited to</dt><dd>{facts.good}</dd></div>
      </dl>
      <p className="inspector-note">{facts.lesson}</p>
    </section>
  </div>;
}
