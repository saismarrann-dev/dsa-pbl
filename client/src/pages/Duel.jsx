import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Icon from '../components/Icon.jsx';
import { request } from '../services/api.js';
import { colorFor, lanesUntil, ruleFor, stepIndex, workloadKey } from '../lib/trace.js';
import { Bubble, Fly, SitePage, policyPoster } from '../site/kit.jsx';
import '../site/duel.css';

/* Two policies race on the same workload. Every state shown comes from the C engine's
   step-by-step trace of that policy; this page only plays the two traces on one clock. */
const policies = [
  ['FCFS', 'First come, first served'], ['SJF', 'Shortest job first'], ['RR', 'Round Robin'],
  ['CFS', 'Fair scheduler (CFS)'], ['PRIORITY', 'Priority with aging'], ['MLFQ', 'Multilevel feedback']
];
const policyName = Object.fromEntries(policies);
/* Each policy's card takes its poster's colour, with ink that reads on it. */
const tones = { FCFS: ['#ffd400', '#111'], SJF: ['#c8f26b', '#111'], RR: ['#ff5a1f', '#111'], CFS: ['#2733ff', '#fff'], PRIORITY: ['#ff9bd2', '#111'], MLFQ: ['#8a2be2', '#fff'] };
const speeds = [[1, 2], [2, 4], [4, 8]]; /* label ×, time units per second */

function usePolicyTrace(state, algorithm) {
  const key = `${algorithm}|${workloadKey(state)}`;
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!state.total) return undefined;
    const abort = new AbortController();
    request(`/simulation/trace?algorithm=${algorithm}`, 'GET', undefined, abort.signal)
      .then(trace => setResult({ key, trace }))
      .catch(error => { if (!abort.signal.aborted) setResult({ key, error: error.message }); });
    return () => abort.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return result?.key === key ? result : null;
}

/* Total time processes have spent READY up to time t: the lanes' ready time is exactly waiting time. */
function waitedUntil(trace, t) {
  return lanesUntil(trace, t).reduce((sum, lane) =>
    sum + lane.spans.filter(s => s.state === 'READY').reduce((a, s) => a + s.end - s.start, 0), 0);
}

function Chip({ pid, processes }) {
  const p = processes.find(x => x.pid === pid);
  return <motion.span layout className="dl-chip"
    initial={{ opacity: 0, scale: 0.6, rotateX: -70 }} animate={{ opacity: 1, scale: 1, rotateX: 0 }} exit={{ opacity: 0, scale: 0.6 }}
    transition={{ type: 'spring', stiffness: 500, damping: 34 }} title={p?.name}>
    <i style={{ background: colorFor(processes, pid) }} />P{pid}
  </motion.span>;
}

const stateNames = ['NEW', 'READY', 'RUNNING', 'BLOCKED', 'COMPLETED'];

/* The engine lane state each process is in during the time unit containing t. */
function laneStateAt(lane, t) {
  const span = lane.spans.find(s => s.start <= t && t < s.end) ?? lane.spans.at(-1);
  return span?.state ?? 'NEW';
}

/* ---------- Face-off: the two posters squaring up ---------- */

function Faceoff({ left, right, winner, playing, still }) {
  const pose = side => {
    const sign = side === 'left' ? -1 : 1;
    const id = side === 'left' ? left : right;
    const won = winner === id, lost = winner && winner !== id;
    return { rotate: sign * (won ? 2 : lost ? 14 : 8), rotateY: sign * (won ? 0 : -22), y: won ? -16 : lost ? 26 : 0, scale: won ? 1.08 : lost ? 0.9 : 1, opacity: lost ? 0.55 : 1 };
  };
  const card = side => {
    const id = side === 'left' ? left : right;
    const sign = side === 'left' ? -1 : 1;
    return <motion.div className={`dl-face dl-face-${side}${playing ? ' is-playing' : ''}`}
      initial={still ? false : { x: sign * 380, rotateY: sign * -70, opacity: 0 }}
      animate={{ x: 0, ...pose(side) }} transition={{ type: 'spring', stiffness: 90, damping: 16, delay: still ? 0 : 0.15 }}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.img key={id} src={policyPoster(id)} alt="" draggable="false"
          initial={still ? false : { rotateY: sign * 90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} exit={{ rotateY: sign * -90, opacity: 0 }}
          transition={{ duration: 0.28 }} />
      </AnimatePresence>
      {winner === id && <motion.span className="dl-face-tag" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 10 }}>Winner</motion.span>}
    </motion.div>;
  };
  return <div className="dl-faceoff" aria-hidden="true">
    <Bubble tone="blue" className="dl-face-b1">@{left.toLowerCase()}</Bubble>
    <Bubble tone="dark" className="dl-face-b2">@{right.toLowerCase()}</Bubble>
    {card('left')}
    <motion.div className="dl-vs" initial={still ? false : { scale: 0, rotate: -120 }} animate={{ scale: 1, rotate: playing ? 360 : 0 }}
      transition={playing ? { rotate: { duration: 6, repeat: Infinity, ease: 'linear' }, scale: { type: 'spring' } } : { type: 'spring', stiffness: 160, damping: 14, delay: still ? 0 : 0.5 }}>
      <i /><i /><b>VS</b>
    </motion.div>
    {card('right')}
  </div>;
}

/* ---------- Picking each corner ---------- */

function Picker({ side, value, other, onPick, still }) {
  return <Fly className={`dl-picker dl-picker-${side}`} still={still} from={{ x: side === 'left' ? -80 : 80, rotateY: side === 'left' ? 30 : -30, opacity: 0 }}>
    <div className="dl-picker-head">
      <span>{side === 'left' ? 'Left corner' : 'Right corner'}</span>
      <strong>{policyName[value]}</strong>
    </div>
    <div className="dl-picker-cards" role="group" aria-label={`${side === 'left' ? 'Left' : 'Right'} policy`}>
      {policies.map(([id, name]) => <button type="button" key={id} aria-pressed={value === id} disabled={id === other}
        onClick={() => onPick(id)} title={id === other ? `${name} is in the other corner` : name}>
        <img src={policyPoster(id)} alt="" draggable="false" />
        <span className="site-visually-hidden">{name}</span>
      </button>)}
    </div>
  </Fly>;
}

/* ---------- One side of the arena ---------- */

function Side({ side, trace, t, end, processes, winner, decided, still }) {
  /* The step snapshot at the start of this unit gives remaining work and the engine's ready ranking. */
  const step = trace.steps[stepIndex(trace, Math.floor(t))];
  /* Once this policy's own run is over, its final snapshot is the truth (a process finishing at the last instant has no completed span). */
  const over = t >= trace.steps.at(-1).t;
  const rows = trace.pids.map((pid, i) => ({ pid, state: over ? stateNames[step.p[i][0]] : laneStateAt(trace.lanes[i], t),
    remaining: step.p[i][1], rank: step.p[i][5] }));
  const running = rows.find(r => r.state === 'RUNNING' || r.state === 'SWITCH');
  const ready = rows.filter(r => r.state === 'READY').sort((a, b) => (a.rank < 0 ? 99 : a.rank) - (b.rank < 0 ? 99 : b.rank));
  const blocked = rows.filter(r => r.state === 'BLOCKED');
  const done = rows.filter(r => r.state === 'COMPLETED');
  const runningProcess = running && processes.find(p => p.pid === running.pid);
  const lanes = lanesUntil(trace, t);
  const segments = lanes.flatMap(l => l.spans.filter(s => s.state === 'RUNNING').map(s => ({ ...s, pid: l.pid })));
  const waited = waitedUntil(trace, t);
  const rule = ruleFor(trace.algorithm);
  const [bg, ink] = tones[trace.algorithm];
  const lost = decided && !winner;
  const sign = side === 'left' ? 1 : -1;

  return <Fly as="article" still={still} offset={['start 1', 'start 0.6']}
    from={{ rotateX: 35, rotateY: sign * 22, y: 140, z: -200, opacity: 0 }}
    className="dl-side-slot" aria-label={policyName[trace.algorithm]}>
    <motion.div className={`dl-side${winner ? ' is-winner' : ''}${lost ? ' is-loser' : ''}`} style={{ '--bg': bg, '--ink': ink }}
      animate={{ scale: winner ? 1.03 : lost ? 0.96 : 1, rotate: winner ? sign * -1.4 : 0, y: winner ? -10 : 0 }}
      transition={{ type: 'spring', stiffness: 140, damping: 16 }}>
      {winner && <motion.span className="dl-side-tag" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 8 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }}>Winner</motion.span>}
      <header className="dl-side-head">
        <img src={policyPoster(trace.algorithm)} alt="" />
        <div>
          <h2>{policyName[trace.algorithm]}</h2>
          <p>Picks the {rule.short}.</p>
        </div>
      </header>

      <div className="dl-cpu">
        <span className="dl-cpu-label">CPU</span>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={running?.pid ?? 'idle'} className="dl-cpu-body"
            initial={{ rotateX: -90, y: 20, opacity: 0 }} animate={{ rotateX: 0, y: 0, opacity: 1 }} exit={{ rotateX: 90, y: -20, opacity: 0 }} transition={{ duration: 0.26 }}>
            {running ? <><strong><i style={{ background: colorFor(processes, running.pid) }} />P{running.pid}</strong>
              <small>{running.state === 'SWITCH' ? 'Context switch: loading' : `${runningProcess?.name}, ${running.remaining} left`}</small></>
              : <><strong className="idle">{done.length === rows.length ? 'Done' : 'Idle'}</strong><small>{done.length === rows.length ? 'Every process finished.' : 'Nothing ready to run.'}</small></>}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="dl-queues">
        {[['Ready, next first', ready, 'empty'], ['Blocked on I/O', blocked, 'none'], ['Finished', done, 'none yet']].map(([label, list, none]) =>
          <div key={label} className="dl-queue">
            <span className="dl-queue-label">{label}<b>{list.length}</b></span>
            <div className="dl-chips"><AnimatePresence initial={false}>{list.map(r => <Chip key={r.pid} pid={r.pid} processes={processes} />)}</AnimatePresence>
              {!list.length && <span className="dl-empty">{none}</span>}</div>
          </div>)}
      </div>

      <div className="dl-gantt" aria-hidden="true">
        {segments.map((s, i) => <span key={i} style={{ left: `${s.start / end * 100}%`, width: `${(s.end - s.start) / end * 100}%`, background: colorFor(processes, s.pid) }} />)}
        <i style={{ left: `${Math.min(t, end) / end * 100}%` }} />
      </div>

      <dl className="dl-stats">
        <div><dt>Waited so far</dt><dd>{waited.toFixed(0)}</dd></div>
        <div><dt>Finished</dt><dd>{done.length}/{rows.length}</dd></div>
        <div><dt>Context switches</dt><dd>{step.switches}</dd></div>
      </dl>
    </motion.div>
  </Fly>;
}

export default function Duel({ state, setPage }) {
  const still = useReducedMotion();
  const [left, setLeft] = useState('FCFS');
  const [right, setRight] = useState('SJF');
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const a = usePolicyTrace(state, left);
  const b = usePolicyTrace(state, right);
  const ready = a?.trace && b?.trace;
  const end = ready ? Math.max(a.trace.steps.at(-1).t, b.trace.steps.at(-1).t, 1) : 1;
  const frame = useRef(0);

  /* A new matchup or workload starts from the beginning. */
  const matchKey = `${left}|${right}|${workloadKey(state)}`;
  useEffect(() => { setT(0); setPlaying(false); }, [matchKey]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const unitsPerSecond = speeds.find(s => s[0] === speed)[1];
    const tick = now => {
      const dt = (now - last) / 1000;
      last = now;
      setT(current => {
        const next = Math.min(end, current + dt * unitsPerSecond);
        if (next >= end) setPlaying(false);
        return next;
      });
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [playing, speed, end]);

  const result = useMemo(() => {
    if (!ready) return null;
    const n = Math.max(1, a.trace.pids.length);
    return { left: waitedUntil(a.trace, end) / n, right: waitedUntil(b.trace, end) / n };
  }, [ready, a, b, end]);

  const waitedLeft = ready ? waitedUntil(a.trace, t) : 0;
  const waitedRight = ready ? waitedUntil(b.trace, t) : 0;
  const finished = ready && t >= end;
  /* The marker leans toward the side that has kept processes waiting less. */
  const lead = waitedLeft === waitedRight ? 0.5 : waitedLeft / (waitedLeft + waitedRight);
  const leader = waitedLeft < waitedRight ? left : waitedRight < waitedLeft ? right : null;
  const winner = finished && result ? (result.left < result.right ? left : result.right < result.left ? right : null) : null;
  const play = () => { if (finished) setT(0); setPlaying(p => !p); };

  return <SitePage page="duel" setPage={setPage} className="dl">
    <section className="dl-hero site-3d" aria-labelledby="dl-title">
      <p className="site-eyebrow">Scheduler duel</p>
      <h1 id="dl-title">Two policies. <span>Same jobs, one clock.</span></h1>
      <Faceoff left={left} right={right} winner={winner} playing={playing} still={still} />
      <p className="dl-hero-sub">Watch who each policy runs, who waits, and who finishes first. Lower total waiting wins.</p>
      <div className="dl-controls">
        <button type="button" className="site-pill site-pill-dark" disabled={!ready} onClick={play}>
          <Icon name={playing ? 'pause' : 'play'} size={16} />{playing ? 'Pause' : finished ? 'Play again' : t > 0 ? 'Resume' : 'Start the duel'}</button>
        <button type="button" className="site-pill site-pill-light" disabled={!ready || t === 0} onClick={() => { setPlaying(false); setT(0); }}>
          <Icon name="reset" size={16} />Restart</button>
        <div className="dl-speed" role="group" aria-label="Playback speed">
          {speeds.map(([s]) => <button type="button" key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>)}
        </div>
      </div>
    </section>

    <section className="site-wrap dl-pickers site-3d" aria-label="Choose the policies">
      <Picker side="left" value={left} other={right} onPick={setLeft} still={still} />
      <Picker side="right" value={right} other={left} onPick={setRight} still={still} />
    </section>

    {!state.total ? <section className="site-wrap dl-empty-state">
      <h2>No jobs to race yet.</h2>
      <p>Add a process or load a workload preset on the overview, then come back for the duel.</p>
      <a className="site-pill site-pill-dark" href="#dashboard" onClick={event => { event.preventDefault(); setPage('dashboard'); }}>Open the overview</a>
    </section>
      : a?.error || b?.error ? <p role="alert" className="site-wrap dl-error">{a?.error || b?.error}</p>
      : !ready ? <p className="site-wrap dl-wait" role="status">Tracing both policies in the C engine…</p>
      : <>
        <div className="site-wrap site-3d">
          <Fly className="dl-clock" still={still} from={{ rotateX: 60, y: 80, scale: 0.9, opacity: 0 }} aria-label="Duel clock" role="group">
            <div className="dl-time"><span>t =</span><strong>{String(Math.floor(t)).padStart(2, '0')}</strong><small>of {end}</small></div>
            <div className="dl-clock-main">
              <input type="range" min={0} max={end} step={0.01} value={t} aria-label="Duel time"
                onChange={e => { setPlaying(false); setT(Number(e.target.value)); }} />
              <div className="dl-tug" role="img" aria-label={leader ? `${policyName[leader]} has less waiting so far` : 'Level so far'}>
                <img src={policyPoster(left)} alt="" />
                <div className="dl-tug-bar"><motion.i animate={{ left: `${lead * 100}%` }} transition={{ type: 'spring', stiffness: 160, damping: 22 }} /></div>
                <img src={policyPoster(right)} alt="" />
              </div>
              <p className="dl-lead">{t === 0 ? 'Press start. The marker leans toward whichever policy has kept processes waiting less.'
                : leader ? <>{policyName[leader]} is ahead by <strong>{Math.abs(waitedLeft - waitedRight).toFixed(0)}</strong> units of waiting.</> : 'Dead level so far.'}</p>
            </div>
          </Fly>
        </div>

        <div className="site-wrap site-3d">
          <AnimatePresence>
            {finished && result && <motion.section className="dl-result" role="status"
              initial={still ? { opacity: 0 } : { opacity: 0, rotateX: -70, y: 60 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 120, damping: 16 }}>
              {winner ? <>
                <img src={policyPoster(winner)} alt="" />
                <div><h2>{policyName[winner]} <span>wins.</span></h2>
                  <p>Average wait {Math.min(result.left, result.right).toFixed(1)} against {Math.max(result.left, result.right).toFixed(1)} on the same jobs.</p></div>
              </> : <div><h2>A draw.</h2><p>Both policies kept processes waiting {result.left.toFixed(1)} units on average.</p></div>}
            </motion.section>}
          </AnimatePresence>
        </div>

        <div className="site-wrap dl-arena site-3d">
          <Side side="left" trace={a.trace} t={t} end={end} processes={state.processes} winner={winner === left} decided={Boolean(finished && winner)} still={still} />
          <Side side="right" trace={b.trace} t={t} end={end} processes={state.processes} winner={winner === right} decided={Boolean(finished && winner)} still={still} />
        </div>
      </>}
  </SitePage>;
}
