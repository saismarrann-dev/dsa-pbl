import { useCallback, useEffect, useState } from 'react';

/* A playhead over the engine trace. While "follow live" is on it tracks the running simulation;
   any scrub, step, or replay detaches it so the run can be studied at any speed, backwards too. */
export function useTracePlayer(trace, liveIndex) {
  const [follow, setFollow] = useState(true);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const last = trace ? trace.steps.length - 1 : 0;
  const shown = follow ? Math.min(liveIndex, last) : Math.min(index, last);

  useEffect(() => {
    if (!playing) return;
    if (shown >= last) { setPlaying(false); return; }
    const timer = setTimeout(() => setIndex(shown + 1), 850 / speed);
    return () => clearTimeout(timer);
  }, [playing, shown, speed, last]);

  const seek = useCallback(next => {
    setFollow(false);
    setPlaying(false);
    setIndex(Math.max(0, Math.min(last, next)));
  }, [last]);

  const toggle = useCallback(() => {
    if (playing) { setPlaying(false); return; }
    setFollow(false);
    setIndex(shown >= last ? 0 : shown);
    setPlaying(true);
  }, [playing, shown, last]);

  const followLive = useCallback(value => {
    setFollow(value);
    if (value) setPlaying(false);
  }, []);

  return { index: shown, last, playing, speed, follow, seek, toggle, setSpeed, followLive };
}

/* Everything the visuals need at one playhead position, read straight from engine output. */
export function snapshot(trace, index, processes) {
  const step = trace.steps[index];
  const meta = new Map(processes.map((p, i) => [p.pid, { ...p, order: i }]));
  let doneOrder = 0;
  const bodies = trace.pids.map((pid, j) => {
    const [code, remaining, vruntime, effective, level, rank] = step.p[j];
    const p = meta.get(pid);
    return {
      pid, order: p?.order ?? j, name: p?.name ?? '', burst: p?.burst ?? remaining,
      state: ['NEW', 'READY', 'RUNNING', 'BLOCKED', 'COMPLETED'][code],
      remaining, vruntime, effective, level, rank,
      doneSlot: code === 4 ? doneOrder++ : -1,
      switching: step.loading === pid
    };
  });
  return { step, bodies, events: trace.events.filter(e => e.step === index) };
}
