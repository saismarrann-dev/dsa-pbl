import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { processColors } from '../lib/trace.js';
import { pickShot } from '../lib/theatreDirector.js';

/* Process Orbit. The CPU core is a star. Ready processes orbit it on rings ordered by the engine's
   own dispatch rank (inner ring = next to run), the running process is pulled in to the core,
   blocked processes drift out to the I/O belt, unarrived ones wait below the plane, and finished
   ones rise into the halo. Body size shows remaining CPU burst. */

const RANK_BASE = 3.1, RANK_GAP = 0.72, IO_RADIUS = 7.6, HALO_Y = 3.7;
const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const colorOf = order => processColors[order % processColors.length];
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

function labelTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 48;
  const g = canvas.getContext('2d');
  g.font = '600 26px "Segoe UI", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(232, 240, 234, 0.92)';
  g.fillText(text, 64, 24);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

function target(body, total) {
  switch (body.state) {
    case 'RUNNING': return { radius: 1.45, y: 0, speed: 2.4, glow: body.switching ? 0.8 : 1.7 };
    case 'READY': return { radius: RANK_BASE + body.rank * RANK_GAP, y: 0, speed: 0.75 / (1 + body.rank * 0.45), glow: 0.75 };
    case 'BLOCKED': return { radius: IO_RADIUS, y: -0.5, speed: 0.12, glow: 0.35 };
    case 'COMPLETED': return { radius: 2.3, y: HALO_Y, speed: 0.18, glow: 0.7, angle: (body.doneSlot / Math.max(1, total)) * Math.PI * 2 };
    default: return { radius: 10.5, y: -3, speed: 0.03, glow: 0.12 };
  }
}

function Body({ body, total }) {
  const group = useRef();
  const mesh = useRef();
  const motion = useRef({ angle: (body.order / Math.max(1, total)) * Math.PI * 2, radius: 10.5, y: -3, scale: 0.3 });
  const color = useMemo(() => new THREE.Color(colorOf(body.order)), [body.order]);
  const label = useMemo(() => labelTexture(`P${body.pid}`), [body.pid]);
  useEffect(() => () => label.dispose(), [label]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const m = motion.current;
    const goal = target(body, total);
    if (goal.angle !== undefined) m.angle = damp(m.angle, goal.angle + performance.now() / 1000 * goal.speed, 3, dt);
    else if (!reduceMotion) m.angle += goal.speed * dt;
    m.radius = damp(m.radius, goal.radius, 3.2, dt);
    m.y = damp(m.y, goal.y, 3.2, dt);
    const size = 0.16 + 0.26 * Math.sqrt(Math.max(body.remaining, 0.4) / Math.max(1, body.burst));
    m.scale = damp(m.scale, body.state === 'COMPLETED' ? 0.16 : size, 4, dt);
    group.current.position.set(Math.cos(m.angle) * m.radius, m.y, Math.sin(m.angle) * m.radius);
    mesh.current.scale.setScalar(m.scale);
    const material = mesh.current.material;
    material.emissiveIntensity = damp(material.emissiveIntensity, goal.glow, 5, dt);
  });

  return <group ref={group}>
    <mesh ref={mesh}>
      <sphereGeometry args={[1, 32, 32]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.2} roughness={0.35} metalness={0.1} toneMapped={false} />
    </mesh>
    <sprite position={[0, 0.62, 0]} scale={[0.9, 0.34, 1]}>
      <spriteMaterial map={label} transparent depthWrite={false} opacity={body.state === 'NEW' ? 0.35 : 0.95} />
    </sprite>
  </group>;
}

function Ring({ radius, y = 0, color, opacity, width = 0.012 }) {
  return <mesh rotation-x={-Math.PI / 2} position-y={y}>
    <ringGeometry args={[radius - width, radius + width, 160]} />
    <meshBasicMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} toneMapped={false} />
  </mesh>;
}

function Core({ running, recent, progress, switching }) {
  const mesh = useRef();
  const light = useRef();
  const source = running ?? recent;
  const color = useMemo(() => new THREE.Color(source ? colorOf(source.order) : '#3a4a42'), [source]);
  useFrame(({ clock }) => {
    const pulse = reduceMotion ? 1 : 1 + Math.sin(clock.elapsedTime * (switching ? 22 : 3)) * (switching ? 0.12 : 0.04);
    mesh.current.scale.setScalar(pulse);
    const material = mesh.current.material;
    material.emissive.lerp(switching ? new THREE.Color('#f2f5f3') : color, 0.12);
    material.emissiveIntensity = damp(material.emissiveIntensity, running ? 1.35 : recent ? 0.55 : 0.25, 6, 1 / 60);
    light.current.color.copy(material.emissive);
    light.current.intensity = running ? 22 : recent ? 10 : 5;
  });
  return <group>
    <mesh ref={mesh}>
      <icosahedronGeometry args={[0.78, 3]} />
      <meshStandardMaterial color="#1b2620" emissive={color} emissiveIntensity={0.4} roughness={0.25} toneMapped={false} />
    </mesh>
    <pointLight ref={light} intensity={10} distance={18} decay={1.6} />
    {running && <mesh rotation-x={-Math.PI / 2} key={Math.round(progress * 100)}>
      <torusGeometry args={[1.05, 0.035, 8, 96, Math.max(0.001, progress * Math.PI * 2)]} />
      <meshBasicMaterial color={colorOf(running.order)} toneMapped={false} />
    </mesh>}
  </group>;
}

/* An expanding shock ring on every dispatch and context switch. */
function Pulse({ trigger, strong }) {
  const mesh = useRef();
  const start = useRef(-10);
  useEffect(() => { if (trigger) start.current = performance.now() / 1000; }, [trigger]);
  useFrame(() => {
    const age = performance.now() / 1000 - start.current;
    const visible = age >= 0 && age < 0.9;
    mesh.current.visible = visible;
    if (!visible) return;
    mesh.current.scale.setScalar(1 + age * (strong ? 7 : 4));
    mesh.current.material.opacity = (1 - age / 0.9) * (strong ? 0.9 : 0.5);
  });
  return <mesh ref={mesh} rotation-x={-Math.PI / 2} visible={false}>
    <ringGeometry args={[0.95, 1.05, 96]} />
    <meshBasicMaterial color={strong ? '#f4f7f5' : '#7fd1aa'} transparent toneMapped={false} side={THREE.DoubleSide} />
  </mesh>;
}

function Controls({ enabled }) {
  const { camera, gl } = useThree();
  const controls = useRef();
  useEffect(() => {
    if (!controls.current) return;
    controls.current.enabled = enabled;
    controls.current.autoRotate = enabled && !reduceMotion;
    if (enabled) { controls.current.target.set(0, 0, 0); camera.fov = 45; camera.updateProjectionMatrix(); }
  }, [enabled, camera]);
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.enablePan = false;
    c.minDistance = 7;
    c.maxDistance = 26;
    c.maxPolarAngle = Math.PI * 0.62;
    c.autoRotate = !reduceMotion;
    c.autoRotateSpeed = 0.35;
    controls.current = c;
    return () => c.dispose();
  }, [camera, gl]);
  useFrame(() => { if (controls.current?.enabled) controls.current.update(); });
  return null;
}

/* Flies the camera between Theatre.js shots chosen from the engine events of each step. */
function CinematicCamera({ director, events, index }) {
  const { camera } = useThree();
  const state = useRef({ shot: 'wide', until: 0, target: new THREE.Vector3() });
  useEffect(() => {
    const shot = pickShot(events);
    if (!shot) return;
    state.current.shot = shot;
    state.current.until = performance.now() / 1000 + director.shots[shot].value.hold;
  }, [index, events, director]);
  useFrame((_, delta) => {
    const s = state.current;
    if (s.shot !== 'wide' && performance.now() / 1000 > s.until) s.shot = 'wide';
    const { position, lookAt, fov } = director.shots[s.shot].value;
    const rate = reduceMotion ? 20 : 2.2, dt = Math.min(delta, 0.05);
    camera.position.set(damp(camera.position.x, position.x, rate, dt), damp(camera.position.y, position.y, rate, dt), damp(camera.position.z, position.z, rate, dt));
    s.target.set(damp(s.target.x, lookAt.x, rate, dt), damp(s.target.y, lookAt.y, rate, dt), damp(s.target.z, lookAt.z, rate, dt));
    camera.lookAt(s.target);
    camera.fov = damp(camera.fov, fov, rate, dt);
    camera.updateProjectionMatrix();
  });
  return null;
}

function Starfield() {
  const geometry = useMemo(() => {
    const points = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const r = 30 + Math.random() * 30, theta = Math.random() * Math.PI * 2, phi = Math.acos(2 * Math.random() - 1);
      points.set([r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(points, 3));
    return g;
  }, []);
  return <points geometry={geometry}><pointsMaterial size={0.07} color="#9db8aa" transparent opacity={0.55} /></points>;
}

export default function ProcessOrbit({ snap, index, director }) {
  const total = snap.bodies.length;
  const running = snap.bodies.find(b => b.state === 'RUNNING');
  const recent = snap.step.ran ? snap.bodies.find(b => b.pid === snap.step.ran) : null;
  const progress = running ? 1 - running.remaining / Math.max(1, running.burst) : 0;
  const ready = snap.bodies.filter(b => b.state === 'READY').length;
  const switched = snap.events.some(e => e.kind === 'SWITCH');
  const dispatched = snap.events.some(e => e.kind === 'DISPATCH');

  return <Canvas camera={{ position: [0, 7.5, 13.5], fov: 45 }} dpr={[1, 2]} gl={{ antialias: true, powerPreference: 'high-performance' }}>
    <color attach="background" args={['#0b1310']} />
    <fog attach="fog" args={['#0b1310', 16, 40]} />
    <ambientLight intensity={0.28} />
    <Starfield />
    <Core running={running} recent={recent} progress={progress} switching={Boolean(snap.step.loading)} />
    {Array.from({ length: Math.max(ready, 1) }, (_, rank) =>
      <Ring key={rank} radius={RANK_BASE + rank * RANK_GAP} color="#6fae8f" opacity={rank === 0 ? 0.42 : 0.16} />)}
    <Ring radius={IO_RADIUS} y={-0.5} color="#c2665a" opacity={0.32} width={0.02} />
    <Ring radius={2.3} y={HALO_Y} color="#8fd3b0" opacity={0.25} />
    {snap.bodies.map(body => <Body key={body.pid} body={body} total={total} />)}
    <Pulse trigger={dispatched ? index : 0} strong={switched} />
    <Controls enabled={!director} />
    {director && <CinematicCamera director={director} events={snap.events} index={index} />}
    <EffectComposer multisampling={0}>
      <Bloom intensity={0.85} luminanceThreshold={0.45} luminanceSmoothing={0.25} mipmapBlur />
      <Vignette offset={0.25} darkness={0.7} />
    </EffectComposer>
  </Canvas>;
}
