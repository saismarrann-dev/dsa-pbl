import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { processColors } from '../lib/trace.js';

/* Rail network: the five-state process model drawn as a transit map. Each process is a train.
   When the engine reports an event for a process, its train travels the matching line:
   admit, dispatch, preempt, I/O block, wake-up, exit. The ready platform is ordered by the
   engine's dispatch rank, so the train at the front is the next one to run. */

const TRAIN_W = 50, TRAIN_H = 22;
const lines = {
  admit: { d: 'M 190 270 L 236 270', color: '#8a9089', label: 'admit', lx: 213, ly: 258 },
  dispatch: { d: 'M 556 270 L 626 270', color: '#285c4c', label: 'dispatch', lx: 591, ly: 258 },
  exit: { d: 'M 724 270 L 800 270', color: '#3a3f37', label: 'exit', lx: 762, ly: 258 },
  preempt: { d: 'M 675 225 C 675 110, 470 104, 440 150 L 440 180', color: '#c58a24', label: 'timeout / preempt', lx: 560, ly: 102 },
  block: { d: 'M 675 300 L 675 410', color: '#b5574a', label: 'I/O request', lx: 712, ly: 356 },
  wake: { d: 'M 560 455 C 420 455, 396 420, 396 340', color: '#2f8f9d', label: 'I/O done', lx: 456, ly: 470 }
};
const eventLine = { ARRIVE: 'admit', DISPATCH: 'dispatch', PREEMPT: 'preempt', BLOCK: 'block', WAKE: 'wake', COMPLETE: 'exit' };
const colorOf = order => processColors[order % processColors.length];

/* Where a train parks for its current state. */
function slot(body, bodies) {
  const among = state => bodies.filter(b => b.state === state).sort((a, b) => a.order - b.order).indexOf(body);
  switch (body.state) {
    case 'RUNNING': return { x: 675, y: 270 };
    case 'READY': {
      const column = body.rank % 5, row = Math.floor(body.rank / 5);
      return { x: 515 - column * 58, y: 232 + row * 34 + (row ? 6 : 0) };
    }
    case 'BLOCKED': { const i = among('BLOCKED'); return { x: 600 + (i % 3) * 62, y: 470 + Math.floor(i / 3) * 26 }; }
    case 'COMPLETED': return { x: 840 + (body.doneSlot % 2) * 58, y: 232 + Math.floor(body.doneSlot / 2) * 28 };
    default: { const i = among('NEW'); return { x: 80 + (i % 2) * 58, y: 248 + Math.floor(i / 2) * 28 }; }
  }
}

function Station({ x, y, w, h, title, note, tone }) {
  return <g className={`rail-station ${tone ?? ''}`}>
    <rect x={x} y={y} width={w} height={h} rx="10" />
    <text className="rail-station-title" x={x + 12} y={y + 20}>{title}</text>
    <text className="rail-station-note" x={x + 12} y={y + 35}>{note}</text>
  </g>;
}

export default function RailNetwork({ snap, index, stepMs }) {
  const trains = useRef(new Map());
  const paths = useRef({});
  const positions = useRef(new Map());
  const previous = useRef(index);

  useLayoutEffect(() => {
    const forward = index === previous.current + 1;
    previous.current = index;
    const duration = Math.min(0.9, Math.max(0.25, (stepMs / 1000) * 0.75));
    const timelines = [];
    for (const body of snap.bodies) {
      const el = trains.current.get(body.pid);
      if (!el) continue;
      const goal = slot(body, snap.bodies);
      const place = point => gsap.set(el, { x: point.x - TRAIN_W / 2, y: point.y - TRAIN_H / 2 });
      const from = positions.current.get(body.pid);
      positions.current.set(body.pid, goal);
      const route = forward ? snap.events.filter(e => e.pid === body.pid && eventLine[e.kind]).map(e => eventLine[e.kind]) : [];
      if (!from || !forward || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { place(goal); continue; }
      const tl = gsap.timeline();
      let cursor = from;
      for (const name of route) {
        const path = paths.current[name];
        if (!path) continue;
        const length = path.getTotalLength();
        const start = path.getPointAtLength(0);
        const legTime = duration / (route.length + 1);
        const hop = { ...cursor };
        tl.to(hop, { x: start.x, y: start.y, duration: legTime * 0.35, ease: 'power1.inOut', onUpdate: () => place(hop) });
        const progress = { p: 0 };
        tl.to(progress, { p: 1, duration: legTime, ease: 'power1.inOut', onUpdate: () => place(path.getPointAtLength(progress.p * length)) });
        cursor = path.getPointAtLength(length);
      }
      const last = { ...cursor };
      tl.to(last, { x: goal.x, y: goal.y, duration: route.length ? duration / (route.length + 1) * 0.6 : duration * 0.6, ease: 'power2.out', onUpdate: () => place(last) });
      timelines.push(tl);
    }
    return () => timelines.forEach(tl => tl.progress(1).kill());
  }, [snap, index, stepMs]);

  const lit = new Set(snap.events.map(e => eventLine[e.kind]).filter(Boolean));
  const running = snap.bodies.find(b => b.state === 'RUNNING');

  return <svg className="rail-map" viewBox="0 70 960 440" role="img"
    aria-label={`Rail map of process states. ${['NEW', 'READY', 'RUNNING', 'BLOCKED', 'COMPLETED'].map(s => `${s.toLowerCase()}: ${snap.bodies.filter(b => b.state === s).length}`).join(', ')}.`}>
    <Station x={40} y={180} w={150} h={150} title="Arrivals yard" note="Not arrived yet" />
    <Station x={236} y={180} w={320} h={150} title="Ready platform" note="Front of the platform runs next →" tone="ready" />
    <Station x={626} y={225} w={98} h={90} title="CPU" note={running ? (snap.step.loading ? 'switching' : `P${running.pid} running`) : 'idle'} tone={running ? 'busy' : ''} />
    <Station x={556} y={410} w={240} h={90} title="I/O depot" note="Blocked, waiting for a device" tone="io" />
    <Station x={800} y={170} w={140} h={200} title="Terminus" note="Finished" />
    {Object.entries(lines).map(([name, line]) => <g key={name} className={`rail-line ${lit.has(name) ? 'lit' : ''}`}>
      <path d={line.d} className="rail-bed" />
      <path d={line.d} ref={el => { if (el) paths.current[name] = el; }} className="rail-track" style={{ stroke: line.color }} />
      <text x={line.lx} y={line.ly} className="rail-line-label" style={{ fill: line.color }} textAnchor="middle">{line.label}</text>
    </g>)}
    {snap.bodies.map(body => <g key={body.pid} ref={el => { if (el) trains.current.set(body.pid, el); else trains.current.delete(body.pid); }}
      className={`rail-train ${body.state.toLowerCase()} ${body.switching ? 'switching' : ''}`}>
      <title>{`P${body.pid} ${body.name}: ${body.state.toLowerCase()}${body.state === 'READY' ? `, position ${body.rank + 1} in the ready order` : ''}, ${body.remaining} of ${body.burst} units left`}</title>
      <rect width={TRAIN_W} height={TRAIN_H} rx="7" style={{ fill: colorOf(body.order) }} />
      <rect className="rail-train-progress" x="4" y={TRAIN_H - 5} height="2.5" rx="1.25"
        width={Math.max(0, (TRAIN_W - 8) * (1 - body.remaining / Math.max(1, body.burst)))} />
      <text x={TRAIN_W / 2} y={TRAIN_H / 2 + 1} textAnchor="middle" dominantBaseline="middle">P{body.pid}</text>
    </g>)}
  </svg>;
}
