import { useEffect, useMemo, useRef, useState } from 'react';
import { select } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import gsap from 'gsap';
import Icon from '../components/Icon.jsx';

const eventLabels = {
  BEFORE: 'Before balancing', AFTER: 'After balancing', CURRENT: 'Current tree',
  INSERTION: 'Inserted node', DELETION: 'Deleted node', RED_RED_VIOLATION: 'Red–red violation',
  UNCLE_RECOLORING: 'Uncle recoloring', LEFT_ROTATION: 'Left rotation',
  RIGHT_ROTATION: 'Right rotation', ROOT_RECOLORING: 'Root recoloring', RECOLORING: 'Recoloring'
};
export const describeEvent = frame => eventLabels[frame?.event] ?? 'Current tree';

function layoutTree(frame) {
  if (!frame?.nodes.length) return null;
  const nodes = new Map(frame.nodes.map((node, index) => [node.pid, { ...node, index }]));
  const width = Math.max(420, nodes.size * 70);
  const step = width / (nodes.size + 1);
  const edges = [];
  let levels = 0;
  function visit(pid, depth) {
    const node = nodes.get(pid);
    if (!node) return;
    node.x = (node.index + 1) * step;
    node.y = 40 + depth * 76;
    levels = Math.max(levels, depth);
    for (const child of [node.left, node.right]) {
      if (!child) continue;
      visit(child, depth + 1);
      edges.push([node, nodes.get(child)]);
    }
  }
  visit(frame.root, 0);
  return { nodes: [...nodes.values()], edges, width, height: Math.max(200, 88 + levels * 76) };
}

export function TreeGraph({ frame, previous }) {
  const layout = useMemo(() => layoutTree(frame), [frame]);
  const removed = useMemo(() => frame?.event === 'DELETION' ?
    layoutTree(previous)?.nodes.find(node => node.pid === frame.pivot) : null, [frame, previous]);
  const svgRef = useRef(null);
  const zoomRef = useRef(null);
  const [transform, setTransform] = useState(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const behavior = zoom().scaleExtent([0.45, 2.8]).on('zoom', event => {
      setTransform(event.transform.toString());
    });
    zoomRef.current = behavior;
    select(svg).call(behavior);
    return () => { select(svg).on('.zoom', null); };
  }, [layout?.width, layout?.height]);

  useEffect(() => {
    if (!svgRef.current || !frame) return;
    const nodes = svgRef.current.querySelectorAll('.graph-node');
    if (nodes.length) {
      gsap.fromTo(nodes, { opacity: 0.72 }, { opacity: 1, duration: 0.26, stagger: 0.015, ease: 'power2.out' });
    }
  }, [frame]);

  if (!layout && !removed) return <div className="tree-empty"><Icon name="tree" size={30} /><span>The runnable tree is empty.</span></div>;

  const width = layout?.width ?? 420;
  const height = layout?.height ?? 200;
  return <div className="tree-scroll d3-zoom-wrap">
    {transform && <button type="button" className="button subtle zoom-reset" onClick={() => {
      if (svgRef.current && zoomRef.current) select(svgRef.current).call(zoomRef.current.transform, zoomIdentity);
      setTransform(null);
    }}>Reset zoom</button>}
    <svg ref={svgRef} className="tree-canvas d3-pannable"
      width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      role="img" aria-label={`Red-Black Tree. Root ${frame.root ?? "none"}, minimum ${frame.minimum ?? "none"}, ${layout?.nodes.length ?? 0} nodes.`}>
      <g transform={transform ?? undefined}>
        {layout?.edges.map(([parent, child]) => <line key={`${parent.pid}-${child.pid}`} className="tree-edge"
          x1={parent.x} y1={parent.y} x2={child.x} y2={child.y} />)}
        {removed && <g className="graph-node graph-exit" aria-hidden="true" key={`exit-${removed.pid}`}
          style={{ transform: `translate(${removed.x}px, ${removed.y}px)` }}>
          <circle className={removed.color.toLowerCase()} r="22" />
        </g>}
        {layout?.nodes.map(node => <g key={node.pid} className="graph-node"
          data-inserted={frame.event === 'INSERTION' && frame.pivot === node.pid ? 'true' : undefined} style={{ transform: `translate(${node.x}px, ${node.y}px)` }}>
          <title>{`P${node.pid} · ${node.color} · vruntime ${node.vruntime}${node.pid === frame.root ? ' · Root' : ''}${node.pid === frame.minimum ? ' · Minimum' : ''}`}</title>
          {node.pid === frame.minimum && <circle className="min-ring" r="27" />}
          {node.pid === frame.pivot && <circle className="pivot-ring" r="31" />}
          <circle className={`node-depth ${node.color.toLowerCase()}`} r="22" cx="3" cy="4" />
          <circle className={node.color.toLowerCase()} r="22" />
          <text className="graph-pid" textAnchor="middle" dominantBaseline="central" fontSize={node.pid > 9999 ? 8 : 11}>P{node.pid}</text>
          <text className="graph-vruntime" y="39" textAnchor="middle">vr {Number(node.vruntime.toFixed(2))}</text>
          {node.pid === frame.root && <text className="graph-root" y="-30" textAnchor="middle">ROOT</text>}
        </g>)}
      </g>
    </svg>
  </div>;
}

export default function TreeVisualizer({ state, replay = false }) {
  const [selected, setSelected] = useState(null);
  const [playing, setPlaying] = useState(false);
  const frames = state.frames ?? [];
  const signature = JSON.stringify(frames);
  const [source, setSource] = useState(signature);
  const index = signature !== source || selected === null || !frames.length ? null : Math.min(selected, frames.length - 1);
  const frame = index === null ? state.tree : frames[index];
  const viewingPlay = playing && index !== null;

  useEffect(() => {
    if (!viewingPlay || index >= frames.length - 1) return;
    const timer = setTimeout(() => setSelected(index + 1), 620);
    return () => clearTimeout(timer);
  }, [index, viewingPlay, frames.length]);

  function show(next, autoplay = false) {
    setSource(signature);
    setSelected(next);
    setPlaying(autoplay);
  }

  return <div>
    <div className="tree-stage"><TreeGraph frame={frame} previous={index > 0 ? frames[index - 1] : null} /></div>
    <div className="legend">
      <span><i className="black-node" /> Black node</span>
      <span><i className="red-node" /> Red node</span>
      <span><i className="min-node" /> Minimum vruntime</span>
    </div>
    {replay && <div className="replay">
      <div className="toolbar">
        <div><strong>{describeEvent(frame)}{frame?.pivot ? ` · P${frame.pivot}` : ''}</strong>
          <p>{index === null ? (frames.length ? `${frames.length} snapshots in the latest trace` : 'No balancing events recorded yet') : `Frame ${index + 1} of ${frames.length}`}</p></div>
        <div className="actions">
          <button type="button" className="button" onClick={() => show(null)} disabled={index === null}>Live view</button>
          <button type="button" className="icon-button bordered" aria-label="Previous frame" disabled={!frames.length || index === 0} onClick={() => show(index === null ? frames.length - 1 : index - 1)}><Icon name="left" /></button>
          <button type="button" className="icon-button bordered" aria-label={viewingPlay && index < frames.length - 1 ? 'Pause replay' : 'Play replay'} disabled={!frames.length}
            onClick={() => viewingPlay && index < frames.length - 1 ? setPlaying(false) : show(0, true)}>
            <Icon name={viewingPlay && index < frames.length - 1 ? 'pause' : 'play'} />
          </button>
          <button type="button" className="icon-button bordered" aria-label="Next frame" disabled={!frames.length || index === frames.length - 1}
            onClick={() => show(index === null ? 0 : index + 1)}><Icon name="right" /></button>
        </div>
      </div>
      {frames.length > 1 && <label className="scrub-bar">
        <span>Scrub balancing frames</span>
        <input type="range" min="0" max={frames.length - 1} value={index ?? frames.length - 1}
          onChange={e => show(Number(e.target.value), false)} aria-label="Scrub balancing frames" />
      </label>}
      {!!frames.length && <div className="frame-list" aria-label="Tree replay frames">{frames.map((item, i) =>
        <button type="button" aria-pressed={i === index} key={i} onClick={() => show(i)}>
          {i + 1}. {describeEvent(item)}{item.pivot ? ` · P${item.pivot}` : ''}
        </button>)}</div>}
    </div>}
  </div>;
}
