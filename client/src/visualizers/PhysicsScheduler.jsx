import { useEffect, useRef } from 'react';
import Matter from 'matter-js';

const stateColor = {
  RUNNING: '#67d6a4',
  READY: '#fdaf7a',
  BLOCKED: '#60c7e4',
  COMPLETED: '#4a5c50',
  NEW: '#9382fc'
};

export default function PhysicsScheduler({ state }) {
  const hostRef = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = 340;
    const engine = Matter.Engine.create({ gravity: { x: 0, y: 0.12 } });
    const render = Matter.Render.create({
      element: container,
      engine,
      options: {
        width,
        height,
        wireframes: false,
        background: '#0d120f'
      }
    });

    const walls = [
      Matter.Bodies.rectangle(width / 2, -15, width, 30, { isStatic: true }),
      Matter.Bodies.rectangle(width / 2, height + 15, width, 30, { isStatic: true }),
      Matter.Bodies.rectangle(-15, height / 2, 30, height, { isStatic: true }),
      Matter.Bodies.rectangle(width + 15, height / 2, 30, height, { isStatic: true })
    ];
    Matter.Composite.add(engine.world, walls);

    const mouse = Matter.Mouse.create(render.canvas);
    const mouseConstraint = Matter.MouseConstraint.create(engine, {
      mouse,
      constraint: { stiffness: 0.2, render: { visible: false } }
    });
    Matter.Composite.add(engine.world, mouseConstraint);
    render.mouse = mouse;

    const bodiesByPid = new Map();

    const syncBodies = () => {
      const s = stateRef.current;
      const seen = new Set();
      s.processes.forEach((p, i) => {
        seen.add(p.pid);
        const color = stateColor[p.state] ?? '#9382fc';
        let body = bodiesByPid.get(p.pid);
        if (!body) {
          const r = Math.max(14, Math.min(28, 12 + p.burst * 0.9));
          body = Matter.Bodies.circle(80 + (i * 55) % (width - 160), 70 + (i * 25) % 120, r, {
            restitution: 0.72,
            frictionAir: 0.025,
            render: { fillStyle: color, strokeStyle: '#ffffff', lineWidth: 1.5 }
          });
          body.label = `P${p.pid}`;
          bodiesByPid.set(p.pid, body);
          Matter.Composite.add(engine.world, body);
        } else {
          body.render.fillStyle = color;
          body.render.lineWidth = p.pid === s.runningProcess ? 3.5 : 1.5;
        }
      });

      for (const [pid, body] of bodiesByPid.entries()) {
        if (!seen.has(pid)) {
          Matter.Composite.remove(engine.world, body);
          bodiesByPid.delete(pid);
        }
      }
    };

    const cpuCenter = { x: width * 0.5, y: height * 0.42 };
    Matter.Events.on(engine, 'beforeUpdate', () => {
      syncBodies();
      const s = stateRef.current;
      for (const p of s.processes) {
        const body = bodiesByPid.get(p.pid);
        if (!body) continue;
        if (p.pid === s.runningProcess) {
          // Pull running process into CPU gravity well
          const dx = cpuCenter.x - body.position.x;
          const dy = cpuCenter.y - body.position.y;
          Matter.Body.applyForce(body, body.position, { x: dx * 0.00018, y: dy * 0.00018 });
        } else if (p.state === 'BLOCKED') {
          // Pull blocked I/O processes to right chamber
          const dx = width * 0.85 - body.position.x;
          Matter.Body.applyForce(body, body.position, { x: dx * 0.00008, y: -0.0005 });
        }
      }
    });

    Matter.Events.on(render, 'afterRender', () => {
      const ctx = render.context;
      ctx.save();
      // Draw CPU Gravity Well target
      ctx.beginPath();
      ctx.arc(cpuCenter.x, cpuCenter.y, 44, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(103, 214, 164, 0.55)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#8fb89d';
      ctx.font = '600 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CPU GRAVITY WELL', cpuCenter.x, cpuCenter.y + 58);

      // Draw PIDs on orbs
      ctx.setLineDash([]);
      ctx.fillStyle = '#0d120f';
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.textBaseline = 'middle';
      for (const body of bodiesByPid.values()) {
        ctx.fillText(body.label, body.position.x, body.position.y);
      }
      ctx.restore();
    });

    const runner = Matter.Runner.create();
    Matter.Runner.run(runner, engine);
    Matter.Render.run(render);

    return () => {
      Matter.Render.stop(render);
      Matter.Runner.stop(runner);
      Matter.World.clear(engine.world, false);
      Matter.Engine.clear(engine);
      if (render.canvas.parentNode === container) container.removeChild(render.canvas);
    };
  }, []);

  return (
    <div className="heavy-canvas-wrap">
      <div className="heavy-hud">
        <span>MATTER.JS 2D PHYSICS · GRAB & THROW PROCESS ORBS</span>
        <span>GREEN: CPU · ORANGE: READY · CYAN: I/O</span>
      </div>
      <div ref={hostRef} className="heavy-canvas-box" />
    </div>
  );
}
