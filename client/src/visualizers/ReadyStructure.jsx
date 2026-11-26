import Icon from '../components/Icon.jsx';
import TreeVisualizer from './TreeVisualizer.jsx';

export const readyInfo = {
  CFS: { title: 'Red-Black Tree', rule: 'Lowest virtual runtime first', detail: 'The minimum node wins. Process weight controls how fast virtual runtime grows.' },
  FCFS: { title: 'FIFO ready queue', rule: 'Oldest ready entry first', detail: 'New arrivals and I/O wake-ups join the tail.' },
  SJF: { title: 'Shortest-job min heap', rule: 'Shortest remaining CPU burst first', detail: 'The heap root wins. Other nodes show actual heap layout.' },
  RR: { title: 'Round Robin ring buffer', rule: 'Front of the ring first', detail: 'When a time slice expires, the unfinished process returns to the tail.' },
  PRIORITY: { title: 'Priority ready list', rule: 'Lowest effective priority number first', detail: 'Waiting improves priority every five ready-time units. Ties go to the oldest ready entry.' }
};

export function nextReady(state) {
  switch (state.algorithm) {
    case 'CFS': return state.tree.minimum;
    case 'FCFS': return state.structures.queue[0];
    case 'SJF': return state.structures.heap[0]?.pid;
    case 'RR': return state.structures.circular.items[0]?.pid;
    case 'PRIORITY': return state.priorityQueue[0]?.pid;
    default: return null;
  }
}

function ReadyChip({ pid, label, detail, next, names }) {
  return <div className={`ready-chip ${next ? 'next' : ''}`}>
    <small>{label}</small><strong>P{pid}</strong>
    <span className="ready-name" title={names.get(pid)}>{names.get(pid)}</span>
    {detail && <code>{detail}</code>}
  </div>;
}

function HeapView({ entries, names }) {
  return <div className="ready-heap" aria-label="Binary heap levels">
    {Array.from({ length: Math.floor(Math.log2(entries.length)) + 1 }, (_, depth) => {
      const start = 2 ** depth - 1;
      return <div className="heap-level" key={depth}>
        {entries.slice(start, start * 2 + 1).map(({ pid, key }, index) =>
          <ReadyChip key={pid} pid={pid} names={names} next={depth === 0}
            label={depth === 0 ? 'ROOT · NEXT' : `INDEX ${start + index}`} detail={`burst ${key}`} />)}
      </div>;
    })}
  </div>;
}

export default function ReadyStructure({ state, replay = false }) {
  const { algorithm, structures, priorityQueue } = state;
  if (algorithm === 'CFS') return <TreeVisualizer state={state} replay={replay} />;
  const names = new Map(state.processes.map(p => [p.pid, p.name]));

  if (!state.ready) return <div className="tree-empty"><Icon name="layers" size={27} />No processes waiting for the CPU.</div>;
  if (algorithm === 'SJF') return <HeapView entries={structures.heap} names={names} />;
  if (algorithm === 'PRIORITY') return <div className="table-scroll">
    <table className="priority-table">
      <thead><tr><th scope="col">Rank</th><th scope="col">Process</th><th scope="col">Base</th><th scope="col">Effective</th><th scope="col">Ready wait</th></tr></thead>
      <tbody>{priorityQueue.map(({ pid, base, effective, wait }, i) => <tr key={pid}>
        <td className="numeric">{i === 0 ? 'NEXT' : i + 1}</td>
        <td><span className="process-cell"><code>P{pid}</code>{names.get(pid)}</span></td>
        <td className="numeric">{base}</td><td className="numeric">{effective}</td><td className="numeric">{wait}</td>
      </tr>)}</tbody>
    </table>
  </div>;
  const ring = algorithm === 'RR';
  const entries = ring ? structures.circular.items : structures.queue.map(pid => ({ pid }));
  return <div className="ready-lane-wrap">
    {ring && <p>Front at slot {structures.circular.front} · {structures.circular.capacity}-slot capacity</p>}
    <ol className="ready-lane">{entries.map(({ pid, slot }, i) =>
      <li key={pid}><ReadyChip pid={pid} names={names} next={i === 0}
        label={i === 0 ? 'FRONT · NEXT' : i === entries.length - 1 ? 'TAIL' : `POSITION ${i + 1}`}
        detail={ring ? `slot ${slot}` : null} /></li>)}</ol>
  </div>;
}
