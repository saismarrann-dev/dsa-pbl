import { useEffect, useRef } from 'react';

export default function OscilloscopeCanvas({ state }) {
  const canvasRef = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const historyLen = 140;
    const utilBuf = new Array(historyLen).fill(0);
    const readyBuf = new Array(historyLen).fill(0);
    let lastSwitches = stateRef.current.metrics.switches;
    let spike = 0;
    let rafId = 0;

    function draw() {
      rafId = requestAnimationFrame(draw);
      const w = canvas.clientWidth || 720;
      const h = 250;
      if (canvas.width !== w * 2) {
        canvas.width = w * 2;
        canvas.height = h * 2;
      }
      ctx.save();
      ctx.scale(2, 2);

      const s = stateRef.current;
      if (s.metrics.switches !== lastSwitches) {
        spike = 1;
        lastSwitches = s.metrics.switches;
      } else {
        spike *= 0.9;
      }

      utilBuf.push((s.runningProcess ? 1 : 0.08) * 0.7 + spike * 0.3);
      utilBuf.shift();
      readyBuf.push(Math.min(1, s.ready / Math.max(1, s.total)));
      readyBuf.shift();

      // Background + Phosphor Grid
      ctx.fillStyle = '#0a0c33';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(103, 214, 164, 0.09)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 28) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += 28) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      const drawWave = (buf, baseY, amp, color) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i < buf.length; i++) {
          const x = (i / (buf.length - 1)) * w;
          const jitter = Math.sin(i * 0.45 + performance.now() * 0.01) * 2.5;
          const y = baseY - buf[i] * amp + jitter;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawWave(utilBuf, 115, 76, '#67d6a4');
      drawWave(readyBuf, 215, 65, '#60c7e4');

      ctx.fillStyle = '#8fb89d';
      ctx.font = '600 10px ui-monospace, monospace';
      ctx.fillText('CH1: CPU DISPATCH & CONTEXT-SWITCH SPIKES', 12, 18);
      ctx.fillStyle = '#60c7e4';
      ctx.fillText('CH2: READY QUEUE PRESSURE', 12, 142);

      ctx.restore();
    }
    draw();
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="heavy-canvas-wrap">
      <div className="heavy-hud">
        <span>KERNEL TELEMETRY OSCILLOSCOPE</span>
        <span>UTIL: {state.metrics.utilization.toFixed(1)}% · t = {state.simulationTime}</span>
      </div>
      <canvas ref={canvasRef} className="oscilloscope-canvas" />
    </div>
  );
}
