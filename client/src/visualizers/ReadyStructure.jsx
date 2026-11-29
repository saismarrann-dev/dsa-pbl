import { useEffect, useRef, useState } from 'react';
import { select } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import { AnimatePresence, motion } from 'motion/react';
import Icon from '../components/Icon.jsx';
import TreeVisualizer from './TreeVisualizer.jsx';

export const readyInfo = {
  CFS: { title: 'Red-Black Tree', rule: 'Lowest virtual runtime first', detail: 'The minimum node wins. Process weight controls how fast virtual runtime grows.' },
  FCFS: { title: 'FIFO ready queue', rule: 'Oldest ready entry first', detail: 'New arrivals and I/O wake-ups join the tail.' },
  SJF: { title: 'Shortest-job min heap', rule: 'Shortest remaining CPU burst first', detail: 'The heap root wins. Other nodes show actual heap layout.' },
  RR: { title: 'Round Robin ring buffer', rule: 'Front of the ring first', detail: 'When a time slice expires, the unfinished process returns to the tail.' },
  MLFQ: { title: 'Multilevel feedback queues', rule: 'Highest non-empty queue first, FIFO within it', detail: 'Three Round Robin queues with slices q, 2q and 4q. Using a full slice demotes a process; every 40 units all processes are boosted to the top.' },
  PRIORITY: { title: 'Priority ready list', rule: 'Lowest effective priority number first', detail: 'Waiting improves priority every five ready-time units. Ties go to the oldest ready entry.' }
};

export function nextReady(state) {
  switch (state.algorithm) {
    case 'CFS': return state.tree.minimum;
    case 'FCFS': return state.structures.queue[0];
    case 'SJF': return state.structures.heap[0]?.pid;
    case 'RR': return state.structures.circular.items[0]?.pid;
    case 'PRIORITY': return state.priorityQueue[0]?.pid;
    case 'MLFQ': return state.ranking[0]?.pid;
    default: return null;
  }
}

const chipSpring = { type: 'spring', stiffness: 420, damping: 30 };

function ReadyChip({ pid, label, detail, next, names }) {
  return <motion.div layout layoutId={`ready-chip-${pid}`}
    initial={{ opacity: 0, scale: 0.85, y: 8 }}
    animate={{ opacity: 1, scale: 1, y: 0 }}
    exit={{ opacity: 0, scale: 0.85, y: -8 }}
    transition={chipSpring}
    className={`ready-chip ${next ? 'next' : ''}`}>
    <small>{label}</small><strong>P{pid}</strong>
    <span className="ready-name" title={names.get(pid)}>{names.get(pid)}</span>
    {detail && <code>{detail}</code>}
  </motion.div>;
}

function HeapView({ entries, names }) {
  const svgRef = useRef(null);
  const zoomRef = useRef(null);
  const [transform, setTransform] = useState(null);
  const levels = Math.floor(Math.log2(entries.length)) + 1;
  const width = Math.max(420, 2 ** (levels - 1) * 96);
  const height = Math.max(190, 56 + levels * 72);
  const coords = entries.map((_, i) => {
    const depth = Math.floor(Math.log2(i + 1));
    const levelCount = 2 ** depth;
    const posInLevel = i - (levelCount - 1);
    const step = width / (levelCount + 1);
    return { x: (posInLevel + 1) * step, y: 40 + depth * 70 };
  });

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const behavior = zoom().scaleExtent([0.45, 2.8]).on('zoom', event => {
      setTransform(event.transform.toString());
    });
    zoomRef.current = behavior;
    select(svg).call(behavior);
    return () => { select(svg).on('.zoom', null); };
  }, [width, height]);

  return <div className="tree-stage svg-stage">
    <div className="tree-scroll d3-zoom-wrap">
      {transform && <button type="button" className="button subtle zoom-reset" onClick={() => {
        if (svgRef.current && zoomRef.current) select(svgRef.current).call(zoomRef.current.transform, zoomIdentity);
        setTransform(null);
      }}>Reset zoom</button>}
      <svg ref={svgRef} className="tree-canvas heap-svg d3-pannable" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Binary min-heap tree">
        <g transform={transform ?? undefined}>
          {entries.map((entry, i) => {
            if (i === 0) return null;
            const p = Math.floor((i - 1) / 2);
            return <motion.line key={`edge-${entries[p].pid}-${entry.pid}`}
              className="heap-edge"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, x1: coords[p].x, y1: coords[p].y, x2: coords[i].x, y2: coords[i].y }}
              transition={chipSpring} />;
          })}
          <AnimatePresence>
            {entries.map(({ pid, key }, i) => {
              const { x, y } = coords[i];
              const isRoot = i === 0;
              return <motion.g key={pid}
                initial={{ opacity: 0, scale: 0.4, x, y }}
                animate={{ opacity: 1, scale: 1, x, y }}
                exit={{ opacity: 0, scale: 0.3 }}
                transition={chipSpring}
                className={`heap-node ${isRoot ? 'root' : ''}`}>
                <title>{`P${pid} , ${names.get(pid) ?? ''} , burst ${key} , index ${i}`}</title>
                {isRoot && <circle r="27" className="heap-root-halo" />}
                <circle r="21" className="heap-circle" />
                <text className="heap-pid" textAnchor="middle" dominantBaseline="central" y="-3">P{pid}</text>
                <text className="heap-key" textAnchor="middle" y="11">{key}u</text>
                {isRoot && <text className="heap-root-tag" textAnchor="middle" y="-29">Minimum, next</text>}
              </motion.g>;
            })}
          </AnimatePresence>
        </g>
      </svg>
    </div>
  </div>;
}

function RingBufferView({ circular, names }) {
  const cap = circular.capacity;
  const bySlot = new Map(circular.items.map((item, idx) => [item.slot, { ...item, order: idx }]));
  const cx = 160;
  const cy = 140;
  const radius = 94;
  const slotAngle = idx => (idx / cap) * Math.PI * 2 - Math.PI / 2;
  const frontDeg = (circular.front / cap) * 360;

  return <div className="tree-stage svg-stage ring-wrap">
    <svg className="ring-svg" viewBox="0 0 320 280" width="320" height="280" role="img" aria-label={`Round Robin circular buffer, front at slot ${circular.front}`}>
      <circle cx={cx} cy={cy} r={radius} className="ring-track" />
      <motion.g animate={{ rotate: frontDeg }} transition={chipSpring} style={{ transformOrigin: `${cx}px ${cy}px` }}>
        <line x1={cx} y1={cy} x2={cx} y2={cy - radius + 24} className="ring-pointer" />
        <polygon points={`${cx - 5},${cy - radius + 28} ${cx + 5},${cy - radius + 28} ${cx},${cy - radius + 18}`} className="ring-pointer-head" />
      </motion.g>
      <circle cx={cx} cy={cy} r="28" className="ring-hub" />
      <text x={cx} y={cy - 4} textAnchor="middle" className="ring-hub-label">Front</text>
      <text x={cx} y={cy + 11} textAnchor="middle" className="ring-hub-slot">Slot {circular.front}</text>
      {Array.from({ length: cap }, (_, slot) => {
        const a = slotAngle(slot);
        const x = cx + Math.cos(a) * radius;
        const y = cy + Math.sin(a) * radius;
        const entry = bySlot.get(slot);
        const isFront = slot === circular.front;
        return <g key={slot} transform={`translate(${x}, ${y})`} className={`ring-slot ${entry ? 'occupied' : ''} ${isFront ? 'front' : ''}`}>
          <circle r="18" className="ring-slot-bg" />
          <AnimatePresence>
            {entry && <motion.g key={entry.pid}
              initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }}
              transition={chipSpring}>
              <title>{`Slot ${slot} , P${entry.pid} (${names.get(entry.pid) ?? ''})`}</title>
              <circle r="18" className={`ring-slot-fill ${entry.order === 0 ? 'next' : ''}`} />
              <text textAnchor="middle" dominantBaseline="central" className="ring-slot-pid">P{entry.pid}</text>
            </motion.g>}
          </AnimatePresence>
          {!entry && <text textAnchor="middle" dominantBaseline="central" className="ring-slot-empty">{slot}</text>}
        </g>;
      })}
    </svg>
  </div>;
}

export default function ReadyStructure({ state, replay = false }) {
  const { algorithm, structures, priorityQueue } = state;
  if (algorithm === 'CFS') return <TreeVisualizer state={state} replay={replay} />;
  const names = new Map(state.processes.map(p => [p.pid, p.name]));

  if (!state.ready) return <div className="tree-empty"><Icon name="layers" size={27} />No processes waiting for the CPU.</div>;
  if (algorithm === 'SJF') return <HeapView entries={structures.heap} names={names} />;
  if (algorithm === 'MLFQ') return <div className="mlfq-levels">
    {structures.mlfq.levels.map((level, depth) => <div className="mlfq-level" key={depth}>
      <div className="mlfq-level-head"><strong>Level {depth}</strong><small>slice {level.quantum} unit{level.quantum > 1 ? 's' : ''}{depth === 0 ? ' · highest' : ''}</small></div>
      <ol className="ready-lane"><AnimatePresence mode="popLayout">{level.items.map((pid, i) =>
        <motion.li key={pid} layout transition={chipSpring}><ReadyChip pid={pid} names={names} next={pid === state.ranking[0]?.pid}
          label={i === 0 ? 'Front' : `Position ${i + 1}`} detail={null} /></motion.li>)}</AnimatePresence>
        {!level.items.length && <li className="mlfq-empty">empty</li>}</ol>
    </div>)}
    <p className="mlfq-note">Next priority boost at t={structures.mlfq.nextBoost}. Demotions so far: {structures.counts.mlfq.demote}.</p>
  </div>;
  if (algorithm === 'PRIORITY') return <div className="table-scroll">
    <table className="priority-table">
      <thead><tr><th scope="col">Rank</th><th scope="col">Process</th><th scope="col">Base</th><th scope="col">Effective</th><th scope="col">Ready wait</th></tr></thead>
      <tbody><AnimatePresence>{priorityQueue.map(({ pid, base, effective, wait }, i) => <motion.tr key={pid} layout
        initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}
        transition={chipSpring}>
        <td className="numeric">{i === 0 ? 'Next' : i + 1}</td>
        <td><span className="process-cell"><code>P{pid}</code>{names.get(pid)}</span></td>
        <td className="numeric">{base}</td><td className="numeric">{effective}</td><td className="numeric">{wait}</td>
      </motion.tr>)}</AnimatePresence></tbody>
    </table>
  </div>;
  if (algorithm === 'RR') return <RingBufferView circular={structures.circular} names={names} />;
  const entries = structures.queue.map(pid => ({ pid }));
  return <div className="ready-lane-wrap">
    <ol className="ready-lane"><AnimatePresence mode="popLayout">{entries.map(({ pid }, i) =>
      <motion.li key={pid} layout transition={chipSpring}><ReadyChip pid={pid} names={names} next={i === 0}
        label={i === 0 ? 'Front, next' : i === entries.length - 1 ? 'Tail' : `Position ${i + 1}`}
        detail={null} /></motion.li>)}</AnimatePresence></ol>
  </div>;
}
