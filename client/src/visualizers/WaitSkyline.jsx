import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { processColors } from '../lib/trace.js';

/* Waiting skyline. Time runs along x, one street per process along z. Running time is a low road
   in the process colour; every unit spent waiting in the ready set adds a column whose height grows
   with the current waiting streak, so starvation appears as a skyscraper. Blocked time is a red slab.
   Everything after the playhead is ghosted: it is the engine's projection of the rest of the run. */

const LENGTH = 26, ROW = 1.15;
const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const colorOf = order => processColors[order % processColors.length];
const READY_COLOR = '#e0a43a', BLOCKED_COLOR = '#c2665a', SWITCH_COLOR = '#8e98a4';

function sprite(text, color = 'rgba(226, 236, 230, .92)', size = 26) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const g = canvas.getContext('2d');
  g.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, 128, 32);
  return new THREE.CanvasTexture(canvas);
}

/* Break the engine's lane spans into boxes; ready spans become one column per time unit. */
function buildBlocks(trace, processes) {
  const end = Math.max(1, trace.steps.at(-1).t);
  const unit = LENGTH / end;
  const order = new Map(processes.map((p, i) => [p.pid, i]));
  const blocks = [];
  trace.lanes.forEach((lane, row) => {
    const z = (row - (trace.lanes.length - 1) / 2) * ROW;
    let streak = 0;
    for (const span of lane.spans) {
      if (span.state === 'READY') {
        for (let t = span.start; t < span.end; t++) {
          streak++;
          blocks.push({ start: t, end: t + 1, z, height: Math.min(4.2, 0.2 + 0.15 * streak), color: READY_COLOR, width: 0.78 });
        }
        continue;
      }
      /* A streak is consecutive waiting: it ends when the process runs or leaves for I/O. */
      if (span.state === 'RUNNING' || span.state === 'BLOCKED') streak = 0;
      if (span.state === 'RUNNING') blocks.push({ start: span.start, end: span.end, z, height: 0.16, color: colorOf(order.get(lane.pid) ?? row), width: 0.86, glow: true });
      if (span.state === 'BLOCKED') blocks.push({ start: span.start, end: span.end, z, height: 0.07, color: BLOCKED_COLOR, width: 0.62 });
      if (span.state === 'SWITCH') blocks.push({ start: span.start, end: span.end, z, height: 0.3, color: SWITCH_COLOR, width: 0.5 });
    }
  });
  return { blocks, unit, end };
}

function Blocks({ blocks, unit, now, ghost }) {
  const mesh = useRef();
  const pieces = useMemo(() => blocks.flatMap(b => {
    const start = ghost ? Math.max(b.start, now) : b.start;
    const finish = ghost ? b.end : Math.min(b.end, now);
    return finish > start ? [{ ...b, start, end: finish }] : [];
  }), [blocks, now, ghost]);

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const matrix = new THREE.Matrix4(), color = new THREE.Color();
    pieces.forEach((b, i) => {
      const width = (b.end - b.start) * unit;
      matrix.compose(new THREE.Vector3(-LENGTH / 2 + (b.start * unit) + width / 2, b.height / 2, b.z),
        new THREE.Quaternion(), new THREE.Vector3(Math.max(width - (b.end - b.start === 1 ? unit * 0.12 : 0), 0.02), b.height, b.width));
      m.setMatrixAt(i, matrix);
      m.setColorAt(i, color.set(b.color).multiplyScalar(b.glow && !ghost ? 1.6 : 1));
    });
    m.count = pieces.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [pieces, unit, ghost]);

  return <instancedMesh ref={mesh} args={[null, null, Math.max(1, blocks.length * 2)]} key={blocks.length}>
    <boxGeometry args={[1, 1, 1]} />
    {ghost ? <meshBasicMaterial transparent opacity={0.1} depthWrite={false} />
      : <meshStandardMaterial roughness={0.55} metalness={0.05} toneMapped={false} />}
  </instancedMesh>;
}

function Playhead({ x, rows }) {
  const mesh = useRef();
  useFrame(() => { if (mesh.current) mesh.current.position.x += (x - mesh.current.position.x) * 0.18; });
  return <mesh ref={mesh} position={[x, 1.5, 0]}>
    <boxGeometry args={[0.03, 3, rows * ROW + 0.8]} />
    <meshBasicMaterial color="#8fe0b8" transparent opacity={0.85} toneMapped={false} />
  </mesh>;
}

function Labels({ trace, processes, end, unit }) {
  const textures = useMemo(() => {
    const rows = trace.lanes.map(lane => ({ pid: lane.pid, texture: sprite(`P${lane.pid}`) }));
    const step = Math.max(1, Math.ceil(end / 10));
    const ticks = [];
    for (let t = 0; t <= end; t += step) ticks.push({ t, texture: sprite(`${t}`, 'rgba(160, 186, 172, .85)', 22) });
    return { rows, ticks };
  }, [trace, end]);
  useEffect(() => () => {
    textures.rows.forEach(r => r.texture.dispose());
    textures.ticks.forEach(t => t.texture.dispose());
  }, [textures]);
  const half = (trace.lanes.length - 1) / 2;
  return <group>
    {textures.rows.map((row, i) => <sprite key={row.pid} position={[-LENGTH / 2 - 1.6, 0.3, (i - half) * ROW]} scale={[2.8, 0.7, 1]}>
      <spriteMaterial map={row.texture} transparent depthWrite={false} />
    </sprite>)}
    {textures.ticks.map(tick => <sprite key={tick.t} position={[-LENGTH / 2 + tick.t * unit, 0.05, (half + 1.2) * ROW]} scale={[2.2, 0.55, 1]}>
      <spriteMaterial map={tick.texture} transparent depthWrite={false} />
    </sprite>)}
  </group>;
}

function Controls() {
  const { camera, gl } = useThree();
  const controls = useRef();
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.minDistance = 8;
    c.maxDistance = 44;
    c.maxPolarAngle = Math.PI * 0.48;
    c.autoRotate = false;
    controls.current = c;
    return () => c.dispose();
  }, [camera, gl]);
  useFrame(() => controls.current?.update());
  return null;
}

export default function WaitSkyline({ trace, index, processes }) {
  const { blocks, unit, end } = useMemo(() => buildBlocks(trace, processes), [trace, processes]);
  const now = trace.steps[index].t;
  const rows = trace.lanes.length;
  return <Canvas camera={{ position: [-6, 17, 23], fov: 42 }} dpr={[1, 2]} gl={{ antialias: true }}>
    <color attach="background" args={['#0b1310']} />
    <fog attach="fog" args={['#0b1310', 28, 60]} />
    <hemisphereLight args={['#dfeee6', '#0b1310', 0.7]} />
    <directionalLight position={[-8, 14, 10]} intensity={1.6} />
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.01, 0]}>
      <planeGeometry args={[LENGTH + 6, rows * ROW + 4]} />
      <meshStandardMaterial color="#121d18" roughness={1} />
    </mesh>
    <gridHelper args={[LENGTH + 6, Math.round((LENGTH + 6) / 1), '#1f3329', '#16241d']} position={[0, 0, 0]} />
    <Blocks blocks={blocks} unit={unit} now={now} ghost={false} />
    <Blocks blocks={blocks} unit={unit} now={now} ghost />
    <Playhead x={-LENGTH / 2 + now * unit} rows={rows} />
    <Labels trace={trace} processes={processes} end={end} unit={unit} />
    <Controls />
    <EffectComposer multisampling={0}>
      <Bloom intensity={reduceMotion ? 0.4 : 0.6} luminanceThreshold={0.6} mipmapBlur />
      <Vignette offset={0.3} darkness={0.6} />
    </EffectComposer>
  </Canvas>;
}
