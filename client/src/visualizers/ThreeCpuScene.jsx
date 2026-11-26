import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

function makePidSprite(label, color = '#edf2ec') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 24px ui-monospace, monospace';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 24);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.15, 0.44, 1);
  return sprite;
}

export default function ThreeCpuScene({ state }) {
  const mountRef = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = 420;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c110e');
    scene.fog = new THREE.FogExp2('#0c110e', 0.036);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    camera.position.set(0, 6.4, 11);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4;
    controls.maxDistance = 24;

    scene.add(new THREE.AmbientLight('#8fb89d', 0.9));
    const coreLight = new THREE.PointLight('#67d6a4', 4.5, 24);
    coreLight.position.set(0, 2.2, 0);
    scene.add(coreLight);
    const rimLight = new THREE.DirectionalLight('#60c7e4', 1.5);
    rimLight.position.set(-6, 8, 5);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(28, 28, '#285c4c', '#18241d');
    grid.position.y = -1.6;
    scene.add(grid);

    // CPU Die Base
    const die = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.35, 3.2),
      new THREE.MeshStandardMaterial({ color: '#18221b', metalness: 0.8, roughness: 0.25 })
    );
    die.position.y = -1.3;
    scene.add(die);

    // Utilization Ring (scales with real CPU utilization)
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(2.1, 0.05, 16, 72),
      new THREE.MeshBasicMaterial({ color: '#67d6a4', transparent: true, opacity: 0.8 })
    );
    ring1.rotation.x = Math.PI / 2;
    ring1.position.y = -0.95;
    scene.add(ring1);

    // CPU Core Crystal
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({
        color: '#67d6a4',
        emissive: '#285c4c',
        emissiveIntensity: 1.4,
        metalness: 0.4,
        roughness: 0.15
      })
    );
    crystal.position.y = -0.1;
    scene.add(crystal);

    const coreLabelGroup = new THREE.Group();
    coreLabelGroup.position.set(0, 1.05, 0);
    scene.add(coreLabelGroup);

    const treeGroup = new THREE.Group();
    treeGroup.position.y = 2.7;
    scene.add(treeGroup);

    const ioGroup = new THREE.Group();
    ioGroup.position.set(4.5, 0.2, 0);
    scene.add(ioGroup);

    // Real dispatch bursts (particles shoot into the core on context switches/steps)
    const burstGroup = new THREE.Group();
    scene.add(burstGroup);
    const bursts = [];

    let lastSig = '';
    let lastSwitch = stateRef.current.metrics.switches;
    let lastTime = stateRef.current.simulationTime;

    function syncScene() {
      const s = stateRef.current;
      if (s.metrics.switches !== lastSwitch || s.simulationTime !== lastTime) {
        if (s.runningProcess) {
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            const dot = new THREE.Mesh(
              new THREE.SphereGeometry(0.08, 8, 8),
              new THREE.MeshBasicMaterial({ color: '#67d6a4' })
            );
            dot.position.set(Math.cos(a) * 3.2, 2.2, Math.sin(a) * 3.2);
            burstGroup.add(dot);
            bursts.push({ mesh: dot, t: 0, start: dot.position.clone() });
          }
        }
        lastSwitch = s.metrics.switches;
        lastTime = s.simulationTime;
      }

      const sig = JSON.stringify({
        alg: s.algorithm,
        running: s.runningProcess,
        tree: s.tree?.nodes,
        procs: s.processes.map(p => [p.pid, p.state, p.executed])
      });
      if (sig === lastSig) return;
      lastSig = sig;

      while (coreLabelGroup.children.length) coreLabelGroup.remove(coreLabelGroup.children[0]);
      coreLabelGroup.add(makePidSprite(s.runningProcess ? `EXEC P${s.runningProcess}` : 'IDLE', s.runningProcess ? '#67d6a4' : '#8fb89d'));

      while (treeGroup.children.length) treeGroup.remove(treeGroup.children[0]);
      while (ioGroup.children.length) ioGroup.remove(ioGroup.children[0]);

      // Render I/O Blocked processes on the right I/O bus
      const blocked = s.processes.filter(p => p.state === 'BLOCKED');
      blocked.forEach((p, idx) => {
        const cube = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 0.45, 0.45),
          new THREE.MeshStandardMaterial({ color: '#60c7e4', emissive: '#1e5b70', emissiveIntensity: 0.8 })
        );
        cube.position.set(0, idx * 0.9, 0);
        const lbl = makePidSprite(`I/O P${p.pid}`, '#60c7e4');
        lbl.position.set(0, idx * 0.9 + 0.55, 0);
        ioGroup.add(cube, lbl);
      });

      // Render CFS Red-Black Tree or Ready Queue Orbs
      if (s.algorithm === 'CFS' && s.tree?.nodes?.length) {
        const map = new Map(s.tree.nodes.map((n, i) => [n.pid, { ...n, i }]));
        const step = 1.35;
        const offset = ((map.size - 1) * step) / 2;
        const edges = [];
        const visit = (pid, depth) => {
          const n = map.get(pid);
          if (!n) return;
          n.x = n.i * step - offset;
          n.y = -depth * 1.2 + 1.2;
          n.z = 0;
          for (const c of [n.left, n.right]) {
            if (!c) continue;
            visit(c, depth + 1);
            edges.push([n, map.get(c)]);
          }
        };
        visit(s.tree.root, 0);

        for (const n of map.values()) {
          const isRed = n.color === 'RED';
          const isMin = n.pid === s.tree.minimum;
          const sphere = new THREE.Mesh(
            new THREE.SphereGeometry(isMin ? 0.34 : 0.27, 20, 20),
            new THREE.MeshStandardMaterial({
              color: isRed ? '#e14b32' : '#2a332d',
              emissive: isMin ? '#67d6a4' : isRed ? '#7a1d11' : '#111613',
              emissiveIntensity: isMin ? 1.1 : 0.5,
              roughness: 0.25
            })
          );
          sphere.position.set(n.x, n.y, n.z);
          const lbl = makePidSprite(`P${n.pid}`, isMin ? '#67d6a4' : '#edf2ec');
          lbl.position.set(n.x, n.y + 0.52, n.z);
          treeGroup.add(sphere, lbl);
        }

        const lineMat = new THREE.LineBasicMaterial({ color: '#60c7e4', transparent: true, opacity: 0.7 });
        for (const [a, b] of edges) {
          if (!a || !b) continue;
          const geom = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(a.x, a.y, a.z),
            new THREE.Vector3(b.x, b.y, b.z)
          ]);
          treeGroup.add(new THREE.Line(geom, lineMat));
        }
      } else {
        const readyProcs = s.processes.filter(p => p.state === 'READY');
        readyProcs.forEach((p, idx) => {
          const angle = (idx / Math.max(1, readyProcs.length)) * Math.PI * 2;
          const rx = Math.cos(angle) * 2.5;
          const rz = Math.sin(angle) * 2.5;
          const orb = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 20, 20),
            new THREE.MeshStandardMaterial({
              color: '#fdaf7a',
              emissive: '#8f4717',
              emissiveIntensity: 0.75,
              roughness: 0.2
            })
          );
          orb.position.set(rx, 0, rz);
          const lbl = makePidSprite(`P${p.pid}`, '#fdaf7a');
          lbl.position.set(rx, 0.55, rz);
          treeGroup.add(orb, lbl);
        });
      }
    }

    let rafId = 0;
    const clock = new THREE.Clock();
    function animate() {
      rafId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      const t = clock.elapsedTime;
      const s = stateRef.current;
      const active = Boolean(s.runningProcess);

      syncScene();

      const utilFactor = 0.35 + (s.metrics.utilization / 100) * 2.1;
      crystal.rotation.y += dt * (active ? utilFactor : 0.4);
      crystal.rotation.x = Math.sin(t * 1.4) * 0.16;
      crystal.scale.setScalar(active ? 1 + Math.sin(t * 7) * 0.08 : 1);
      crystal.material.emissive.set(active ? '#67d6a4' : '#285c4c');
      coreLight.intensity = active ? 5.2 + Math.sin(t * 8) * 1.1 : 2.0;

      ring1.rotation.z += dt * (active ? utilFactor * 0.7 : 0.2);
      ioGroup.rotation.y += dt * 0.6;

      // Animate dispatch burst particles flying into Core Crystal
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.t += dt * 2.2;
        if (b.t >= 1) {
          burstGroup.remove(b.mesh);
          bursts.splice(i, 1);
          continue;
        }
        b.mesh.position.lerpVectors(b.start, crystal.position, b.t);
      }

      controls.update();
      renderer.render(scene, camera);
    }
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="heavy-canvas-wrap">
      <div className="heavy-hud">
        <span>THREE.JS 3D KERNEL · LABELED NODES & DISPATCH BURSTS</span>
        <span>{state.runningProcess ? `EXEC P${state.runningProcess}` : 'CORE STANDBY'}</span>
      </div>
      <div ref={mountRef} className="heavy-canvas-box" />
    </div>
  );
}
