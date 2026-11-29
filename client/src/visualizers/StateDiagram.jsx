import { useMemo } from 'react';
import { allEvents, colorFor, eventEdges, stepEvents } from '../lib/trace.js';

const W = 150, H = 92;
const nodes = {
  NEW: { x: 20, y: 30, title: 'New', note: 'Created, not yet arrived' },
  READY: { x: 235, y: 30, title: 'Ready', note: 'Waiting for the CPU' },
  RUNNING: { x: 470, y: 30, title: 'Running', note: 'On CPU core 0' },
  COMPLETED: { x: 690, y: 30, title: 'Exit', note: 'Terminated' },
  BLOCKED: { x: 352, y: 220, title: 'Blocked', note: 'Waiting on I/O' }
};
const mid = (id, side) => {
  const n = nodes[id];
  return { top: [n.x + W / 2, n.y], bottom: [n.x + W / 2, n.y + H], left: [n.x, n.y + H / 2], right: [n.x + W, n.y + H / 2] }[side];
};

const edges = [
  { id: 'admit', label: 'admit', path: () => { const [a, b] = mid('NEW', 'right'), [c, d] = mid('READY', 'left'); return `M${a} ${b} L${c - 4} ${d}`; }, lx: 192, ly: 68 },
  { id: 'dispatch', label: 'dispatch', path: () => `M${nodes.READY.x + W - 20} ${nodes.READY.y} C 360 -14, 400 -14, ${nodes.RUNNING.x + 20} ${nodes.RUNNING.y - 4}`, lx: 385, ly: 6 },
  { id: 'preempt', label: 'timeout / preempt', path: () => `M${nodes.RUNNING.x + 18} ${nodes.RUNNING.y + H} C ${nodes.RUNNING.x} 168, ${nodes.READY.x + W} 168, ${nodes.READY.x + W - 18} ${nodes.READY.y + H + 4}`, lx: 428, ly: 176 },
  { id: 'block', label: 'I/O request', path: () => { const [a, b] = mid('RUNNING', 'bottom'); return `M${a} ${b} C ${a} 200, ${nodes.BLOCKED.x + W + 40} ${nodes.BLOCKED.y + 20}, ${nodes.BLOCKED.x + W + 4} ${nodes.BLOCKED.y + 30}`; }, lx: 580, ly: 200 },
  { id: 'wake', label: 'I/O done (interrupt)', path: () => { const [c, d] = mid('READY', 'bottom'); return `M${nodes.BLOCKED.x - 4} ${nodes.BLOCKED.y + 30} C ${c - 40} ${nodes.BLOCKED.y + 20}, ${c} 200, ${c} ${d + 4}`; }, lx: 190, ly: 200 },
  { id: 'exit', label: 'exit', path: () => { const [a, b] = mid('RUNNING', 'right'), [c, d] = mid('COMPLETED', 'left'); return `M${a} ${b} L${c - 4} ${d}`; }, lx: 655, ly: 68 }
];

function Tokens({ x, y, list, processes, running }) {
  const shown = list.slice(0, 6);
  return <g>
    {shown.map((p, i) => {
      const cx = x + 10 + (i % 3) * 44, cy = y + 46 + Math.floor(i / 3) * 21;
      return <g key={p.pid} className={`sd-token ${p.pid === running ? 'running' : ''}`} transform={`translate(${cx} ${cy})`}>
        <title>{`P${p.pid} · ${p.name}`}</title>
        <rect width="40" height="17" rx="8.5" style={{ fill: colorFor(processes, p.pid) }} />
        <text x="20" y="12.5" textAnchor="middle">P{p.pid}</text>
      </g>;
    })}
    {list.length > 6 && <text className="sd-more" x={x + W - 10} y={y + 84} textAnchor="end">+{list.length - 6} more</text>}
  </g>;
}

/* The classic five-state process model, populated with the live workload. Edges taken in the
   most recent step light up; edge badges count how often each transition has happened. */
export default function StateDiagram({ state, trace, index, compact = false }) {
  const lit = useMemo(() => new Set(trace ? stepEvents(trace, index, state.processes).map(e => eventEdges[e.kind]).filter(Boolean) : []),
    [trace, index, state.processes]);
  const counts = useMemo(() => {
    const totals = {};
    if (trace) for (const e of allEvents(trace, state.processes, index)) {
      const edge = eventEdges[e.kind];
      if (!edge) continue;
      totals[edge] = (totals[edge] ?? 0) + (e.count ?? 1);
    }
    return totals;
  }, [trace, index, state.processes]);
  const groups = Object.fromEntries(Object.keys(nodes).map(id => [id, state.processes.filter(p => p.state === id)]));

  return <div className={`state-diagram ${compact ? 'compact' : ''}`}>
    <svg viewBox="0 -24 860 340" role="img" aria-label={`Five-state process model. ${Object.entries(groups).map(([id, list]) => `${nodes[id].title}: ${list.length}`).join(', ')}.`}>
      <defs>
        <marker id="sd-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="sd-arrowhead" />
        </marker>
        <marker id="sd-arrow-lit" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="sd-arrowhead lit" />
        </marker>
      </defs>
      {edges.map(edge => <g key={edge.id} className={`sd-edge ${lit.has(edge.id) ? 'lit' : ''}`}>
        <path d={edge.path()} markerEnd={`url(#${lit.has(edge.id) ? 'sd-arrow-lit' : 'sd-arrow'})`} />
        <text x={edge.lx} y={edge.ly} textAnchor="middle">{edge.label}{counts[edge.id] ? ` ×${counts[edge.id]}` : ''}</text>
      </g>)}
      {Object.entries(nodes).map(([id, n]) => <g key={id} className={`sd-node ${id.toLowerCase()} ${groups[id].length ? 'occupied' : ''}`}>
        <rect x={n.x} y={n.y} width={W} height={H} rx="6" />
        <text className="sd-title" x={n.x + 10} y={n.y + 19}>{n.title}</text>
        <text className="sd-count" x={n.x + W - 10} y={n.y + 19} textAnchor="end">{groups[id].length}</text>
        <text className="sd-note" x={n.x + 10} y={n.y + 34}>{n.note}</text>
        <Tokens x={n.x} y={n.y} list={groups[id]} processes={state.processes} running={state.runningProcess} />
      </g>)}
    </svg>
  </div>;
}
