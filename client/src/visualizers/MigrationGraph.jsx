import { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape from 'cytoscape';
import Icon from '../components/Icon.jsx';
import { processColors } from '../lib/trace.js';

/* Cytoscape migration graph for the multicore run. Cores are hubs; each process is a node that
   sits beside the core it currently belongs to. Replaying the engine's multicore events moves
   processes between hubs, and every migration, steal, or affinity-missed wake-up thickens the
   edge between the two cores, so the run's load-balancing traffic builds up as a graph. */

const coreColors = ['#2733ff', '#ff6a1f', '#1f8a4c', '#8a2be2'];
const edgeColors = { migrate: '#ffffff', steal: '#e3fb6c', wake: '#ff9bd2' };
const moves = new Set(['MIGRATE', 'STEAL']);

function corePosition(core, cores) {
  if (cores === 1) return { x: 0, y: 0 };
  const angle = -Math.PI / 2 + (core / cores) * Math.PI * 2 + (cores === 2 ? Math.PI / 2 : cores === 4 ? Math.PI / 4 : 0);
  return { x: Math.cos(angle) * 210, y: Math.sin(angle) * 150 };
}

/* Where every process is at time t, read from the engine's event list. */
function placement(run, t) {
  const where = new Map();
  for (const e of run.events) {
    if (e.t > t) break;
    if (['PLACE', 'WAKE', 'MIGRATE', 'STEAL', 'DISPATCH'].includes(e.kind)) where.set(e.pid, { core: e.to, state: 'active' });
    if (e.kind === 'BLOCK') where.set(e.pid, { core: e.from, state: 'blocked' });
    if (e.kind === 'COMPLETE') where.set(e.pid, { core: e.from, state: 'done' });
  }
  return where;
}

function traffic(run, t) {
  const edges = new Map();
  for (const e of run.events) {
    if (e.t > t) break;
    const moved = moves.has(e.kind) || (e.kind === 'WAKE' && e.from >= 0 && e.from !== e.to);
    if (!moved) continue;
    const kind = e.kind === 'STEAL' ? 'steal' : e.kind === 'WAKE' ? 'wake' : 'migrate';
    const id = `${kind}-${e.from}-${e.to}`;
    const edge = edges.get(id) ?? { id, source: `core${e.from}`, target: `core${e.to}`, kind, count: 0, pids: [], last: -1 };
    edge.count++;
    edge.pids.push(e.pid);
    edge.last = e.t;
    edges.set(id, edge);
  }
  return [...edges.values()];
}

export default function MigrationGraph({ run, processes }) {
  const container = useRef(null);
  const cy = useRef(null);
  const [t, setT] = useState(run.metrics.makespan);
  const [playing, setPlaying] = useState(false);
  const order = useMemo(() => new Map(processes.map((p, i) => [p.pid, i])), [processes]);
  const end = run.metrics.makespan;

  useEffect(() => {
    const graph = cytoscape({
      container: container.current,
      userZoomingEnabled: true,
      userPanningEnabled: true,
      boxSelectionEnabled: false,
      autoungrabify: true,
      wheelSensitivity: 0.2,
      style: [
        { selector: 'node.core', style: {
          shape: 'round-rectangle', width: 116, height: 66, 'background-color': 'data(color)', 'border-width': 0,
          label: 'data(label)', 'text-valign': 'center', 'font-size': 15, 'font-weight': 700, color: '#ffffff',
          'font-family': 'Inter Tight Variable, Inter Tight, Helvetica Neue, Arial, sans-serif'
        } },
        { selector: 'node.proc', style: {
          width: 36, height: 36, 'background-color': 'data(color)', 'border-width': 2.5, 'border-color': '#ffffff',
          label: 'data(label)', 'text-valign': 'center', 'font-size': 9.5, 'font-weight': 700, color: '#111111',
          'font-family': 'Inter Tight Variable, Inter Tight, Helvetica Neue, Arial, sans-serif',
          'transition-property': 'opacity, border-width, border-color', 'transition-duration': '250ms'
        } },
        { selector: 'node.proc.blocked', style: { opacity: 0.6, 'border-color': '#ff9bd2', 'border-width': 3, 'border-style': 'dashed' } },
        { selector: 'node.proc.done', style: { opacity: 0.28 } },
        { selector: 'edge', style: {
          width: 'data(width)', 'line-color': 'data(color)', 'target-arrow-color': 'data(color)', 'target-arrow-shape': 'triangle',
          'curve-style': 'bezier', 'control-point-step-size': 60, label: 'data(label)', 'font-size': 10.5, 'font-weight': 600,
          color: '#ffffff', 'text-background-color': '#111111', 'text-background-opacity': 0.92, 'text-background-padding': 4,
          'text-background-shape': 'round-rectangle', 'font-family': 'Inter Tight Variable, Inter Tight, Helvetica Neue, Arial, sans-serif', opacity: 0.9
        } },
        { selector: 'edge.steal', style: { 'line-style': 'dashed' } },
        { selector: 'edge.flash', style: { opacity: 1, 'underlay-color': 'data(color)', 'underlay-opacity': 0.25, 'underlay-padding': 6 } }
      ],
      elements: [
        ...Array.from({ length: run.cores }, (_, core) => ({ group: 'nodes', classes: 'core',
          data: { id: `core${core}`, label: `Core ${core}`, color: coreColors[core] }, position: corePosition(core, run.cores) })),
        ...run.processes.map(p => ({ group: 'nodes', classes: 'proc',
          data: { id: `p${p.pid}`, label: `P${p.pid}`, color: processColors[(order.get(p.pid) ?? 0) % processColors.length] },
          position: { x: 0, y: 260 } }))
      ],
      layout: { name: 'preset', fit: false }
    });
    graph.fit(undefined, 40);
    cy.current = graph;
    return () => { graph.destroy(); cy.current = null; };
  }, [run, order]);

  useEffect(() => {
    const graph = cy.current;
    if (!graph) return;
    const where = placement(run, t);
    const perCore = new Map();
    for (const p of run.processes) {
      const node = graph.$id(`p${p.pid}`);
      const spot = where.get(p.pid);
      node.removeClass('blocked done');
      if (!spot) { node.animate({ position: { x: 0, y: 230 }, style: { opacity: 0.2 } }, { duration: 350 }); continue; }
      if (spot.state !== 'active') node.addClass(spot.state);
      const slot = perCore.get(spot.core) ?? 0;
      perCore.set(spot.core, slot + 1);
      const center = corePosition(spot.core, run.cores);
      const angle = slot * 0.95 + Math.PI / 2;
      const radius = 62 + Math.floor(slot / 6) * 30;
      node.animate({ position: { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius * 0.85 },
        style: { opacity: spot.state === 'done' ? 0.28 : spot.state === 'blocked' ? 0.55 : 1 } }, { duration: 380, easing: 'ease-in-out-cubic' });
    }
    graph.edges().remove();
    graph.add(traffic(run, t).map(edge => ({
      group: 'edges', classes: `${edge.kind}${edge.last === t ? ' flash' : ''}`,
      data: {
        id: edge.id, source: edge.source, target: edge.target, width: 2 + edge.count * 2,
        color: edgeColors[edge.kind],
        label: `${edge.kind === 'steal' ? 'steal' : edge.kind === 'wake' ? 'wake elsewhere' : 'migrate'} ×${edge.count} (${[...new Set(edge.pids)].map(p => `P${p}`).join(', ')})`
      }
    })));
  }, [run, t]);

  useEffect(() => {
    if (!playing) return;
    if (t >= end) { setPlaying(false); return; }
    const timer = setTimeout(() => setT(value => Math.min(end, value + 1)), 420);
    return () => clearTimeout(timer);
  }, [playing, t, end]);

  const recent = run.events.filter(e => e.t === t && (moves.has(e.kind) || (e.kind === 'WAKE' && e.from >= 0 && e.from !== e.to)));

  return <section className="panel migration-panel">
    <div className="panel-heading toolbar">
      <div><h2>Migration graph</h2><p>Cores are hubs and each process sits beside the core that owns it. Replay the run to watch processes move; every migration, steal, or wake-up on a different core thickens the edge between two cores.</p></div>
      <div className="actions">
        <button type="button" className="button primary" onClick={() => { if (!playing && t >= end) setT(0); setPlaying(!playing); }}>
          <Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : t >= end ? 'Replay' : 'Play'}</button>
        <label className="player-scrub migration-scrub"><span>t = {t}</span>
          <input type="range" min="0" max={end} value={t} aria-label="Scrub the multicore run" onChange={e => { setPlaying(false); setT(Number(e.target.value)); }} /></label>
      </div>
    </div>
    <div className="migration-canvas" ref={container} role="img"
      aria-label={`Migration graph across ${run.cores} cores at t=${t}: ${traffic(run, t).map(e => `${e.kind} core ${e.source.slice(4)} to core ${e.target.slice(4)} ×${e.count}`).join('; ') || 'no migrations yet'}.`} />
    <div className="legend">
      <span><i style={{ background: edgeColors.migrate }} />Load-balancer migration</span>
      <span><i style={{ background: edgeColors.steal }} />Work steal (dashed)</span>
      <span><i style={{ background: edgeColors.wake }} />Wake-up on another core</span>
      <span><i className="blocked-key" />Blocked on I/O</span>
      <span aria-live="polite">{recent.length ? recent.map(e => `t=${e.t}: P${e.pid} core ${e.from} → ${e.to}`).join(' · ') : ''}</span>
    </div>
  </section>;
}
