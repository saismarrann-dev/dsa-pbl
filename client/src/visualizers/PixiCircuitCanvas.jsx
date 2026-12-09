import { useEffect, useRef } from 'react';
import { Application, Graphics, Text } from 'pixi.js';

export default function PixiCircuitCanvas({ state }) {
  const hostRef = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;
    let destroyed = false;
    let app = null;

    (async () => {
      app = new Application();
      await app.init({
        resizeTo: container,
        background: '#0a0c33',
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true
      });
      if (destroyed) {
        app.destroy(true, { children: true });
        return;
      }
      container.appendChild(app.canvas);

      const board = new Graphics();
      const particleLayer = new Graphics();
      const labelLayer = new Graphics();
      app.stage.addChild(board, particleLayer, labelLayer);

      const stageNames = ['EVENT HEAP', 'READY', 'CPU CORE', 'I/O WAIT', 'RETIRED'];
      const stageLabels = stageNames.map(name => {
        const txt = new Text({ text: name, style: { fill: 0x8fb89d, fontSize: 10, fontFamily: 'ui-monospace, monospace', fontWeight: '700' } });
        txt.anchor.set(0.5);
        app.stage.addChild(txt);
        return txt;
      });
      const countLabels = stageNames.map(() => {
        const txt = new Text({ text: '0', style: { fill: 0xf7faf7, fontSize: 13, fontFamily: 'ui-monospace, monospace', fontWeight: '700' } });
        txt.anchor.set(0.5);
        app.stage.addChild(txt);
        return txt;
      });

      let prevProcs = new Map(stateRef.current.processes.map(p => [p.pid, p.state]));
      let prevTime = stateRef.current.simulationTime;
      const activePackets = [];
      const shockwaves = [];

      const spawnPacket = (fromIdx, toIdx, color, pid, tag) => {
        const txt = new Text({
          text: `P${pid} ${tag}`,
          style: { fill: color, fontSize: 9.5, fontFamily: 'ui-monospace, monospace', fontWeight: '700' }
        });
        txt.anchor.set(0.5, 1.4);
        app.stage.addChild(txt);
        activePackets.push({ fromIdx, toIdx, progress: 0, speed: 0.028, color, txt });
      };

      const stageCoords = (w, h) => [
        { x: w * 0.11, y: h * 0.48 }, // 0: Event Heap
        { x: w * 0.31, y: h * 0.48 }, // 1: Ready
        { x: w * 0.53, y: h * 0.48 }, // 2: CPU Core
        { x: w * 0.74, y: h * 0.75 }, // 3: I/O Wait
        { x: w * 0.89, y: h * 0.35 }  // 4: Retired
      ];

      app.ticker.add(() => {
        const w = app.screen.width || 720;
        const h = app.screen.height || 360;
        const s = stateRef.current;
        const pts = stageCoords(w, h);

        // Detect real OS transitions from C engine snapshots
        if (s.simulationTime !== prevTime) {
          const curProcs = new Map(s.processes.map(p => [p.pid, p.state]));
          for (const [pid, cur] of curProcs.entries()) {
            const prev = prevProcs.get(pid);
            if (!prev || prev === cur) continue;
            if (prev === 'NEW' && cur === 'READY') spawnPacket(0, 1, 0x60c7e4, pid, 'ADMIT');
            else if (prev === 'READY' && cur === 'RUNNING') {
              spawnPacket(1, 2, 0x67d6a4, pid, 'DISPATCH');
              shockwaves.push({ r: 24, alpha: 0.9 });
            } else if (prev === 'RUNNING' && cur === 'READY') spawnPacket(2, 1, 0xfdaf7a, pid, 'PREEMPT');
            else if (prev === 'RUNNING' && cur === 'BLOCKED') spawnPacket(2, 3, 0x60c7e4, pid, 'I/O');
            else if (prev === 'BLOCKED' && cur === 'READY') spawnPacket(3, 1, 0x67d6a4, pid, 'WAKE');
            else if (cur === 'COMPLETED') spawnPacket(2, 4, 0x67d6a4, pid, 'DONE');
          }
          // Also pulse CPU if same process executed another tick
          if (s.runningProcess) {
            shockwaves.push({ r: 22, alpha: 0.45 });
          }
          prevProcs = curProcs;
          prevTime = s.simulationTime;
        }

        board.clear();
        board.setStrokeStyle({ width: 1, color: 0x19251e, alpha: 0.75 });
        for (let gx = 0; gx < w; gx += 32) board.moveTo(gx, 0).lineTo(gx, h);
        for (let gy = 0; gy < h; gy += 32) board.moveTo(0, gy).lineTo(w, gy);
        board.stroke();

        // Draw PCB bus traces
        const routes = [[0, 1], [1, 2], [2, 3], [3, 1], [2, 4]];
        for (const [a, b] of routes) {
          board.setStrokeStyle({ width: 2, color: 0x2a4032, alpha: 0.9 });
          board.moveTo(pts[a].x, pts[a].y).lineTo(pts[b].x, pts[b].y).stroke();
        }

        // Draw stage nodes & live counts
        const blockedCount = s.processes.filter(p => p.state === 'BLOCKED').length;
        const counts = [
          String(s.structures.future.length),
          String(s.ready),
          s.runningProcess ? `P${s.runningProcess}` : 'IDLE',
          String(blockedCount),
          `${s.completed}/${s.total}`
        ];
        pts.forEach((pt, idx) => {
          const isCpu = idx === 2;
          const activeCpu = isCpu && Boolean(s.runningProcess);
          const r = isCpu ? 28 : 22;
          board.circle(pt.x, pt.y, r).fill({ color: 0x131c16 }).stroke({
            width: activeCpu ? 2.8 : 1.6,
            color: activeCpu ? 0x67d6a4 : 0x3f5e4b
          });
          stageLabels[idx].position.set(pt.x, pt.y + r + 14);
          countLabels[idx].text = counts[idx];
          countLabels[idx].position.set(pt.x, pt.y);
        });

        // Update & draw shockwaves on CPU Core
        particleLayer.clear();
        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.r += 1.4;
          sw.alpha -= 0.025;
          if (sw.alpha <= 0) { shockwaves.splice(i, 1); continue; }
          particleLayer.circle(pts[2].x, pts[2].y, sw.r).stroke({ width: 2, color: 0x67d6a4, alpha: sw.alpha });
        }

        // Update & draw event-driven process packets
        for (let i = activePackets.length - 1; i >= 0; i--) {
          const pkt = activePackets[i];
          pkt.progress += pkt.speed;
          if (pkt.progress >= 1) {
            app.stage.removeChild(pkt.txt);
            pkt.txt.destroy();
            activePackets.splice(i, 1);
            continue;
          }
          const a = pts[pkt.fromIdx];
          const b = pts[pkt.toIdx];
          const x = a.x + (b.x - a.x) * pkt.progress;
          const y = a.y + (b.y - a.y) * pkt.progress;
          particleLayer.circle(x, y, 10).fill({ color: pkt.color, alpha: 0.22 });
          particleLayer.circle(x, y, 5).fill({ color: pkt.color, alpha: 0.96 });
          pkt.txt.position.set(x, y);
        }
      });
    })();

    return () => {
      destroyed = true;
      if (app) {
        if (app.canvas?.parentNode === container) container.removeChild(app.canvas);
        app.destroy(true, { children: true });
      }
    };
  }, []);

  return (
    <div className="heavy-canvas-wrap">
      <div className="heavy-hud">
        <span>PIXI.JS EVENT-DRIVEN BUS · REAL PROCESS PACKETS</span>
        <span>READY: {state.ready} · SWITCHES: {state.metrics.switches}</span>
      </div>
      <div ref={hostRef} className="heavy-canvas-box" />
    </div>
  );
}
