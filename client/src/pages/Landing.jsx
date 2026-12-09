import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGroup, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { request } from '../services/api.js';
import { colorFor, workloadKey } from '../lib/trace.js';
import Icon from '../components/Icon.jsx';
import '@fontsource-variable/inter-tight';
import '../landing.css';

const art = import.meta.glob('../assets/landing/**/*.svg', { eager: true, import: 'default' });
const poster = name => art[`../assets/landing/posters/${name}.svg`];
const tiles = Object.keys(art).filter(k => k.includes('/tiles/')).sort().map(k => art[k]);
const tile = i => tiles[i % tiles.length];

const policyNames = { FCFS: 'First come, first served', SJF: 'Shortest job first', RR: 'Round Robin', CFS: 'Fair scheduler', PRIORITY: 'Priority with aging', MLFQ: 'Multilevel feedback' };

const tour = [
  ['dashboard', 'Overview', 'The workload, every process state, and the policy’s ready structure as the clock runs.'],
  ['tree', 'Scheduler Inspector', 'Replay Red-Black Tree rotations frame by frame and see why the next process wins.'],
  ['lifecycle', 'Process Lifecycle', 'Follow processes from New to Exit, read the kernel event log, and predict the next dispatch.'],
  ['timeline', 'CPU Timeline', 'A Gantt chart with state lanes, queue lengths, and the policy’s own key over time.'],
  ['multicore', 'Multi-core', 'Up to four cores on real threads, with load balancing, work stealing, and a migration graph.'],
  ['performance', 'Performance', 'All six policies on the same jobs, with waiting, response, fairness, and CSV export.'],
  ['duel', 'Scheduler Duel', 'Race two policies on the same jobs, live, and see who keeps processes waiting less.'],
  ['lab', 'Data Structure Lab', 'Poke the tree, heap, hash table, and queues directly, without touching the live run.'],
  ['mission', 'Mission Control', 'A 3D process orbit with sound, a waiting-time skyline, and a rail map of the lifecycle.']
];

const buckets = [['new', 'Not arrived'], ['ready', 'Waiting'], ['blocked', 'Blocked on I/O'], ['done', 'Finished']];
const LOOP_SECONDS = 7;
const HOLD_SECONDS = 2.5;

function useEngine(path, body, key) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const abort = new AbortController();
    request(path, body ? 'POST' : 'GET', body, abort.signal)
      .then(data => setResult({ key, data }))
      .catch(error => { if (!abort.signal.aborted) setResult({ key, error: error.message }); });
    return () => abort.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return result?.key === key ? result : null;
}

function useMedia(query) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatch(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return match;
}

/* ---------- Scroll-driven 3D ---------- */

/* Flies its content in from `from` (x, y, z, rotateX, rotateY, rotate, scale, opacity) to rest as it scrolls
   through `offset`. Inside a .lp-3d parent the rotations read as depth. Reduced motion renders it at rest. */
function Fly({ as = 'div', from = {}, offset = ['start 0.98', 'start 0.6'], still, style, children, ...props }) {
  const ref = useRef(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset });
  const range = [0, 1];
  const x = useTransform(p, range, [from.x ?? 0, 0]);
  const y = useTransform(p, range, [from.y ?? 0, 0]);
  const z = useTransform(p, range, [from.z ?? 0, 0]);
  const rotateX = useTransform(p, range, [from.rotateX ?? 0, 0]);
  const rotateY = useTransform(p, range, [from.rotateY ?? 0, 0]);
  const rotate = useTransform(p, range, [from.rotate ?? 0, 0]);
  const scale = useTransform(p, range, [from.scale ?? 1, 1]);
  const opacity = useTransform(p, range, [from.opacity ?? 0, 1]);
  const Tag = motion[as];
  return <Tag ref={ref} {...props} style={still ? style : { ...style, x, y, z, rotateX, rotateY, rotate, scale, opacity }}>{children}</Tag>;
}

/* Offsets for the i-th of several items, so they arrive one after another. */
const staggered = (i, step = 0.05, start = 0.98, end = 0.62) => [`start ${start - i * step}`, `start ${end - i * step}`];

/* ---------- Hero ---------- */

function Bubble({ children, tone = 'blue', className = '' }) {
  return <span className={`lp-bubble lp-bubble-${tone} ${className}`} aria-hidden="true">{children}</span>;
}

const fan = ['dashboard', 'timeline', 'lifecycle', 'duel', 'multicore', 'mission', 'tree'];

/* One poster: the slot carries the scroll burst, the image carries the entrance and hover. */
function FanCard({ name, i, o, progress, still }) {
  const x = useTransform(progress, [0, 1], [0, o * 150]);
  const y = useTransform(progress, [0, 1], [0, -300 - Math.abs(o) * 90]);
  const z = useTransform(progress, [0, 1], [0, 260 - Math.abs(o) * 120]);
  const rotateX = useTransform(progress, [0, 1], [0, 48]);
  const rotateY = useTransform(progress, [0, 1], [0, o * -22]);
  const opacity = useTransform(progress, [0, 0.75, 1], [1, 1, 0]);
  return <motion.div className="lp-fan-slot" style={still ? { zIndex: i, '--o': o } : { zIndex: i, '--o': o, x, y, z, rotateX, rotateY, opacity }}>
    <motion.img src={poster(name)} alt="" className="lp-fan-card" draggable="false"
      initial={still ? false : { y: 40, rotate: 0, opacity: 0, scale: 0.9 }}
      animate={{ y: Math.abs(o) * 10, rotate: o * 5, opacity: 1, scale: 1 }}
      whileHover={{ y: Math.abs(o) * 10 - 26, scale: 1.04 }}
      transition={{ type: 'spring', stiffness: 120, damping: 18, delay: still ? 0 : 0.25 + Math.abs(o) * 0.06 }} />
  </motion.div>;
}

function PosterFan({ progress, still }) {
  const mid = (fan.length - 1) / 2;
  return <div className="lp-fan" aria-hidden="true">
    {fan.map((name, i) => <FanCard key={name} name={name} i={i} o={i - mid} progress={progress} still={still} />)}
  </div>;
}

function Hero({ open, watch, still }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const titleY = useTransform(scrollYProgress, [0, 1], [0, -120]);
  const titleScale = useTransform(scrollYProgress, [0, 1], [1, 0.86]);
  const titleOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);
  const restY = useTransform(scrollYProgress, [0, 1], [0, 80]);
  const restOpacity = useTransform(scrollYProgress, [0, 0.5], [1, 0]);
  return <section className="lp-hero lp-3d" ref={ref} aria-labelledby="lp-title">
    <motion.h1 id="lp-title" style={still ? undefined : { y: titleY, scale: titleScale, opacity: titleOpacity }}>
      A place to watch your <span>scheduler think.</span>
    </motion.h1>
    <Bubble tone="blue" className="lp-hero-b1">@P104</Bubble>
    <Bubble tone="green" className="lp-hero-b2">@cfs</Bubble>
    <PosterFan progress={scrollYProgress} still={still} />
    <motion.div className="lp-hero-rest" style={still ? undefined : { y: restY, opacity: restOpacity }}>
      <p className="lp-hero-sub">Six scheduling policies run in a C engine. Every decision is drawn as it happens.</p>
      <div className="lp-hero-ctas">
        <a className="lp-pill lp-pill-dark" href="#dashboard" onClick={open('dashboard')}>Open the dashboard</a>
        <a className="lp-pill lp-pill-light" href="#lp-engine" onClick={watch}>Watch it live</a>
      </div>
    </motion.div>
  </section>;
}

/* ---------- Live engine (playback of the multicore run) ---------- */

function usePlayback(end, key, still) {
  const [t, setT] = useState(still ? end : 0);
  const [playing, setPlaying] = useState(!still);
  const clock = useRef(t);
  const seek = value => { clock.current = value; setT(value); };
  useEffect(() => { seek(still ? end : 0); }, [key, end, still]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!playing || !end) return undefined;
    const rate = end / LOOP_SECONDS;
    let last = performance.now(), frame;
    const tick = now => {
      let next = clock.current + (now - last) / 1000 * rate;
      last = now;
      if (next > end + HOLD_SECONDS * rate) next = 0;
      clock.current = next;
      setT(Math.min(next, end));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, end]);
  return { t, playing, setPlaying, seek };
}

/* Each process's state at a whole time unit, replayed from the engine's own event log. */
function statesAt(run, processes, tick) {
  const states = new Map(processes.map(p => [p.pid, { kind: 'new' }]));
  for (const e of run.events) {
    if (e.t > tick) break;
    if (e.kind === 'DISPATCH') states.set(e.pid, { kind: 'running', core: e.to });
    else if (e.kind === 'BLOCK') states.set(e.pid, { kind: 'blocked' });
    else if (e.kind === 'COMPLETE') states.set(e.pid, { kind: 'done' });
    else if (['PLACE', 'PREEMPT', 'WAKE', 'STEAL', 'MIGRATE'].includes(e.kind)) states.set(e.pid, { kind: 'ready' });
  }
  return states;
}

function Chip({ p, processes, big }) {
  return <motion.span layoutId={`lp-chip-${p.pid}`} className={`lp-chip${big ? ' lp-chip-big' : ''}`}
    style={{ '--c': colorFor(processes, p.pid) }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}>
    <i />P{p.pid}<span>{p.name}</span>
  </motion.span>;
}

/* Re-renders once per whole time unit, so chips move once per tick, not once per frame. */
const Flow = memo(function Flow({ run, processes, tick, part }) {
  const states = statesAt(run, processes, tick);
  if (part === 'now') {
    const running = Array.from({ length: run.cores }, () => null);
    processes.forEach(p => { const s = states.get(p.pid); if (s.kind === 'running') running[s.core] = p; });
    return <div className="lp-now">
      {running.map((p, core) => <div className="lp-now-cell" key={core}>
        <span className="lp-now-label"><span className="lp-long">Core </span><span className="lp-short">C</span>{core}</span>
        {p ? <Chip p={p} processes={processes} big /> : <span className="lp-idle">idle</span>}
      </div>)}
    </div>;
  }
  return <div className="lp-buckets">
    {buckets.map(([kind, label]) => {
      const members = processes.filter(p => states.get(p.pid).kind === kind);
      return <div className="lp-bucket" key={kind}>
        <h3>{label}<span>{members.length}</span></h3>
        <div className="lp-bucket-chips">{members.map(p => <Chip key={p.pid} p={p} processes={processes} />)}</div>
      </div>;
    })}
  </div>;
});

/* The story beside the stage: four moments of the run, lit one at a time as the clock passes them. */
function storyOf(run) {
  const end = run.metrics.makespan;
  const steal = run.events.find(e => e.from >= 0 && e.from !== e.to);
  const steps = [
    { t: 0, title: 'Processes land on cores', text: `Each of the ${run.cores} ${run.cores === 1 ? 'core takes' : 'cores takes'} a process from its own run queue.` },
    { t: Math.max(1, Math.round(end * 0.2)), title: 'Every core is a real thread', text: `${run.threads} ${run.threads === 1 ? 'pthread steps' : 'pthreads step'} the clock together, one time unit at a time.` },
    steal
      ? { t: steal.t, title: 'An idle core steals work', text: `At t = ${steal.t}, core ${steal.to} takes P${steal.pid} from core ${steal.from}. Watch for the lime arc.` }
      : { t: Math.round(end * 0.5), title: 'Queues stay balanced', text: 'The balancer moves waiting work so no core sits idle for long.' },
    { t: end, title: 'The schedule finishes', text: `Done at t = ${end}, ${run.speedup.toFixed(2)}× faster than one core.` }
  ];
  return steps.sort((a, b) => a.t - b.t);
}

function Lane({ core, segments, t, end, processes, enter, fly }) {
  const x = useTransform(enter, [0.1 + core * 0.06, 0.45 + core * 0.06], [-140, 0]);
  const z = useTransform(enter, [0.1 + core * 0.06, 0.45 + core * 0.06], [180, 0]);
  const opacity = useTransform(enter, [0.1 + core * 0.06, 0.4 + core * 0.06], [0, 1]);
  return <motion.div className="lp-lane" style={fly ? { x, z, opacity } : undefined}>
    <div className="lp-track">
      {segments.map((s, i) => {
        const shown = Math.min(Math.max(t - s.start, 0), s.end - s.start);
        if (shown <= 0) return null;
        const live = t >= s.start && t < s.end;
        return <span key={i} className={`lp-seg${live ? ' lp-seg-live' : ''}`}
          style={{ left: `${s.start / end * 100}%`, width: `${shown / end * 100}%`, '--c': colorFor(processes, s.pid) }}>
          {(s.end - s.start) / end > 0.07 && shown / (s.end - s.start) > 0.6 ? s.pid : ''}</span>;
      })}
    </div>
  </motion.div>;
}

/* The pinned "Watch it live" stage. `drive` (0–1) is the scroll through the pinned part; while it moves,
   it owns the clock. `enter` (0–1) is the scroll while the stage arrives, for the 3D entrance. */
function Machine({ state, still, drive, enter, heading, pinned }) {
  const [cores, setCores] = useState(4);
  const key = JSON.stringify([workloadKey(state), cores]);
  const result = useEngine('/simulation/multicore', { cores, balance: 4, steal: true }, key);
  const kept = useRef(null);
  if (result?.data) kept.current = result.data;
  const run = result?.data ?? kept.current;
  const end = Math.max(1, run?.metrics.makespan ?? 1);
  const { t, playing, setPlaying, seek } = usePlayback(run ? end : 0, key, still);
  const moves = useMemo(() => run?.events.filter(e => e.from >= 0 && e.from !== e.to) ?? [], [run]);
  const story = useMemo(() => run ? storyOf(run) : [], [run]);
  const [driven, setDriven] = useState(false);

  useMotionValueEvent(drive, 'change', value => {
    if (!run || still) return;
    if (value > 0 && value < 1) {
      if (playing) setPlaying(false);
      if (!driven) setDriven(true);
      seek(Math.min(1, value / 0.92) * end);
    }
  });

  const cardRotate = useTransform(enter, [0, 0.7], [58, 0]);
  const cardScale = useTransform(enter, [0, 0.7], [0.78, 1]);
  const cardY = useTransform(enter, [0, 0.7], [160, 0]);
  const cardOpacity = useTransform(enter, [0, 0.35], [0, 1]);
  const bucketY = useTransform(enter, [0.45, 0.9], [90, 0]);
  const bucketOpacity = useTransform(enter, [0.45, 0.85], [0, 1]);
  const live = enter && !still;
  const activeStep = story.reduce((found, step, i) => (t >= step.t ? i : found), 0);

  const card = !run
    ? <p className="lp-machine-note" role={result?.error ? 'alert' : 'status'}>{result?.error ?? `Asking the C engine to schedule ${cores} cores…`}</p>
    : <>
      <div className="lp-machine-top">
        <div className="lp-clock" aria-hidden="true">
          <span className="lp-clock-t">t = {t.toFixed(1).padStart(4, '0')}</span>
          <span className="lp-clock-of">of {run.metrics.makespan} time units</span>
        </div>
        <div className="lp-cores" role="group" aria-label="Number of cores">
          {[1, 2, 3, 4].map(n => <button type="button" key={n} aria-pressed={cores === n} onClick={() => setCores(n)}>{n}</button>)}
          <span>{cores === 1 ? 'core' : 'cores'}</span>
        </div>
      </div>
      <LayoutGroup>
        <div className="lp-board">
          <Flow run={run} processes={state.processes} tick={Math.floor(t)} part="now" />
          <div className="lp-3d-flat">
            <div className="lp-lanes" role="img" style={{ '--lp-end': end }}
              aria-label={`${run.cores} cores finish the workload in ${run.metrics.makespan} time units, ${run.speedup.toFixed(2)} times faster than one core.`}>
              {run.timelines.map((segments, core) => <Lane key={core} core={core} segments={segments} t={t} end={end}
                processes={state.processes} enter={enter} fly={live} />)}
              <svg className="lp-moves" viewBox={`0 0 100 ${run.cores}`} preserveAspectRatio="none" aria-hidden="true">
                {moves.filter(e => e.t <= t).map((e, i) => {
                  const x = e.t / end * 100, y1 = e.from + 0.5, y2 = e.to + 0.5;
                  return <path key={i} className="lp-move" vectorEffect="non-scaling-stroke" d={`M${x} ${y1} C${x + 2.4} ${y1}, ${x + 2.4} ${y2}, ${x} ${y2}`} />;
                })}
              </svg>
              <i className="lp-playhead" style={{ left: `${t / end * 100}%` }} aria-hidden="true" />
            </div>
            <div className="lp-scrub">
              <button type="button" className="lp-play" onClick={() => setPlaying(p => !p)} aria-label={playing ? 'Pause the schedule' : 'Play the schedule'}>
                <Icon name={playing ? 'pause' : 'play'} size={16} />
              </button>
              <input type="range" min="0" max={end} step="0.1" value={t} aria-label="Scrub through time"
                onChange={event => { setPlaying(false); seek(+event.target.value); }} />
            </div>
          </div>
        </div>
        <motion.div style={live ? { y: bucketY, opacity: bucketOpacity } : undefined}>
          <Flow run={run} processes={state.processes} tick={Math.floor(t)} part="buckets" />
        </motion.div>
      </LayoutGroup>
      <dl className="lp-stats">
        <div><dt>Speedup over one core</dt><dd>{run.speedup.toFixed(2)}×</dd></div>
        <div><dt>Processes stolen</dt><dd>{run.metrics.steals}</dd></div>
        <div><dt>Engine threads</dt><dd>{run.threads} of {run.hostCpus} CPUs</dd></div>
      </dl>
    </>;

  return <div className="lp-stage-grid">
    <aside className="lp-story">
      {heading}
      <ol className="lp-steps">
        {story.map((step, i) => <li key={step.title} className={i === activeStep ? 'is-on' : i < activeStep ? 'is-past' : ''}>
          <button type="button" onClick={() => { setPlaying(false); seek(step.t); }}>
            <span className="lp-step-t">t = {step.t}</span>
            <strong>{step.title}</strong>
            <span className="lp-step-text">{step.text}</span>
          </button>
        </li>)}
      </ol>
      {run && pinned && <p className="lp-story-hint">{driven ? 'Your scroll is the clock. Press play to let it run.' : 'Scroll to drive the clock.'}</p>}
    </aside>
    <div className="lp-3d lp-stage-view">
      <motion.div className="lp-machine" style={live ? { rotateX: cardRotate, scale: cardScale, y: cardY, opacity: cardOpacity } : undefined}>
        {card}
      </motion.div>
    </div>
  </div>;
}

function LiveStage({ state, still, empty }) {
  const pinned = useMedia('(min-width: 1021px) and (min-height: 700px)') && !still;
  const ref = useRef(null);
  const { scrollYProgress: whole } = useScroll({ target: ref, offset: ['start end', 'end end'] });
  // The stage is 3 screens tall: the first screen of scroll brings it in, the other two drive the clock.
  const enter = useTransform(whole, [0, pinned ? 1 / 3 : 0.5], [0, 1], { clamp: true });
  const drive = useTransform(whole, pinned ? [0.36, 0.98] : [2, 3], [0, 1], { clamp: true });
  const heading = <div className="lp-story-head">
    <p className="lp-eyebrow">Watch it live</p>
    <h2 id="lp-engine-title">Gateway to <span>the C engine.</span></h2>
  </div>;
  return <section className={`lp-live${pinned ? ' is-pinned' : ''}`} id="lp-engine" ref={ref} aria-labelledby="lp-engine-title">
    <div className="lp-live-sticky">
      <Bubble tone="dark" className="lp-live-bubble">@core2</Bubble>
      <div className="lp-wrap">
        {empty
          ? <div className="lp-stage-grid"><aside className="lp-story">{heading}</aside>
            <div className="lp-machine"><p className="lp-machine-note">The workload is empty. Open the dashboard and load a preset to see it scheduled here.</p></div></div>
          : <Machine state={state} still={still} drive={drive} enter={enter} heading={heading} pinned={pinned} />}
      </div>
    </div>
  </section>;
}

/* ---------- Scroll-revealed statement ---------- */

function Word({ children, progress, range }) {
  const opacity = useTransform(progress, range, [0.14, 1]);
  const y = useTransform(progress, range, [18, 0]);
  const rotateX = useTransform(progress, range, [60, 0]);
  return <motion.span className="lp-word" style={{ opacity, y, rotateX }}>{children}</motion.span>;
}

const statement = ['Whether', 'you’re', { img: 3 }, 'learning', 'how', 'a', 'kernel', 'picks', 'the', 'next', 'process', '/', 'or', 'teaching', 'it,', { img: 8 },
  'KernelX', 'turns', 'every', 'scheduling', 'decision', { img: 14 }, 'into', 'something', 'you', 'can', 'watch.'];

function Statement({ still }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.45'] });
  const n = statement.length;
  return <section className="lp-statement lp-3d" ref={ref}>
    <Bubble tone="dark" className="lp-statement-b1">@student</Bubble>
    <Bubble tone="blue" className="lp-statement-b2">@professor</Bubble>
    <p>{statement.map((part, i) => {
      const range = [i / n, Math.min(1, (i + 1.5) / n)];
      const content = typeof part === 'string' ? part : <img className="lp-inline-tile" src={tile(part.img)} alt="" />;
      return still ? <span key={i}>{content} </span> : <Word key={i} progress={scrollYProgress} range={range}>{content}</Word>;
    })}</p>
  </section>;
}

/* ---------- Deck of views ---------- */

function Deck({ open, still }) {
  const [active, setActive] = useState(6);
  const narrow = useMedia('(max-width: 1020px)');
  const [page, title, text] = tour[active];
  return <section className="lp-wrap lp-deck lp-3d" aria-labelledby="lp-deck-title">
    <Fly className="lp-deck-card" still={still} from={{ x: -120, rotateY: 35, opacity: 0, scale: 0.9 }}>
      <span className="lp-small-icon"><Icon name="layers" size={16} /></span>
      <h2 id="lp-deck-title">Nine ways to <span>look inside</span></h2>
      <div className="lp-deck-detail" aria-live="polite">
        <p className="lp-deck-count">{String(active + 1).padStart(2, '0')} of 09</p>
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
      <a className="lp-pill lp-pill-dark" href={`#${page}`} onClick={open(page)}>Open {title}</a>
    </Fly>
    <ul className="lp-deck-cards">
      {tour.map(([p, t], i) => <li key={p} style={{ '--i': i }} className={i === active ? 'is-active' : ''}>
        <Fly as="a" href={`#${p}`} onClick={open(p)} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} aria-label={t}
          still={still || narrow} offset={staggered(i, 0.035, 1, 0.7)}
          from={{ x: 260, y: 220, z: -300, rotateY: -50, rotate: 14, opacity: 0 }}>
          <img src={poster(p)} alt="" draggable="false" />
        </Fly>
      </li>)}
    </ul>
  </section>;
}

/* ---------- Policies, laid out like a price table ---------- */

function Policies({ state, still }) {
  const result = useEngine('/simulation/comparison', undefined, workloadKey(state));
  const runs = result?.data?.comparison;
  const sorted = runs ? [...runs].sort((a, b) => a.metrics.waiting - b.metrics.waiting) : [];
  const best = sorted[0], worst = sorted.at(-1);
  const end = runs ? Math.max(...runs.map(r => r.time), 1) : 1;

  return <section className="lp-wrap lp-policies lp-3d" aria-labelledby="lp-policies-title">
    <Fly className="lp-policies-text" still={still} from={{ y: 60, rotateX: 40, opacity: 0 }}>
      <span className="lp-small-icon"><Icon name="chart" size={16} /></span>
      <h2 id="lp-policies-title">Six schedules</h2>
      <p>{best && worst && best.metrics.waiting !== worst.metrics.waiting
        ? `Same jobs, six policies. ${policyNames[best.algorithm]} keeps processes waiting ${best.metrics.waiting > 0 ? `${(worst.metrics.waiting / best.metrics.waiting).toFixed(1)}× less` : 'far less'} than ${policyNames[worst.algorithm].toLowerCase()}.`
        : 'Same jobs, six policies. The number is the average time a process spent waiting; lower is better.'}</p>
    </Fly>
    {result?.error ? <p role="alert">{result.error}</p>
      : !runs ? <p role="status">Running six policies…</p>
      : <ol className="lp-plans">
        {runs.map((r, i) => {
          const isBest = r === best;
          const [whole, frac] = r.metrics.waiting.toFixed(1).split('.');
          return <Fly as="li" key={r.algorithm} className={isBest ? 'is-best' : ''} still={still}
            offset={staggered(i, 0.04, 1, 0.66)} from={{ rotateY: -80, rotateX: 20, y: 80, z: -200, opacity: 0 }}>
            <span className="lp-plan-name">{policyNames[r.algorithm] ?? r.algorithm}</span>
            {isBest && <span className="lp-plan-tag">Best</span>}
            <span className="lp-plan-num"><b>{whole}</b><small>.{frac}</small></span>
            <span className="lp-plan-bar" aria-hidden="true">
              {r.timeline.filter(s => s.pid > 0).map((s, j) => <i key={j}
                style={{ left: `${s.start / end * 100}%`, width: `${(s.end - s.start) / end * 100}%`, background: colorFor(state.processes, s.pid) }} />)}
            </span>
            <span className="lp-plan-foot">Average wait. All done at t = {r.time}.</span>
          </Fly>;
        })}
      </ol>}
  </section>;
}

/* ---------- Process cloud ---------- */

const cloud = [
  [3, 6, 0], [12, 15, 1], [21, 3, 2], [30, 14, 3], [39, 2, 4], [49, 12, 5], [58, 2, 6], [67, 15, 7], [76, 4, 8], [86, 13, 9], [95, 2, 10],
  [2, 74, 11], [11, 83, 12], [20, 71, 13], [29, 84, 14], [38, 75, 15], [56, 82, 16], [65, 72, 17], [74, 84, 18], [84, 74, 19], [94, 82, 20]
];

/* A tile starts packed at the centre, deep in the screen, and flies out to its place as the cloud scrolls in. */
function CloudTile({ x, y, i, progress, still }) {
  const dx = useTransform(progress, [0, 1], [(50 - x) * 12, 0]);
  const dy = useTransform(progress, [0, 1], [(45 - y) * 6, 0]);
  const z = useTransform(progress, [0, 1], [-600, 0]);
  const rotate = useTransform(progress, [0, 1], [i % 2 ? -40 : 40, 0]);
  const opacity = useTransform(progress, [0, 0.3], [0, 1]);
  return <motion.div className="lp-cloud-slot" style={{ left: `${x}%`, top: `${y}%`, ...(still ? {} : { x: dx, y: dy, z, rotate, opacity }) }}>
    <img className="lp-cloud-tile" src={tile(i)} alt="" style={{ '--d': `${(i % 5) * -1.3}s`, '--s': `${5 + (i % 4)}s` }} />
  </motion.div>;
}

function Cloud({ state, still }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.55'] });
  const textScale = useTransform(scrollYProgress, [0, 1], [0.7, 1]);
  const textOpacity = useTransform(scrollYProgress, [0.3, 1], [0, 1]);
  return <section className="lp-cloud lp-3d" ref={ref} aria-labelledby="lp-cloud-title">
    {cloud.map(([x, y, i]) => <CloudTile key={i} x={x} y={y} i={i} progress={scrollYProgress} still={still} />)}
    <motion.div className="lp-cloud-text" style={still ? undefined : { scale: textScale, opacity: textOpacity }}>
      <span className="lp-small-icon"><Icon name="cycle" size={16} /></span>
      <h2 id="lp-cloud-title">Every process gets its turn</h2>
      <p>{state.total ? `${state.total} processes, six policies, up to four cores.` : 'Six policies, up to four cores.'} The engine keeps them all moving.</p>
    </motion.div>
  </section>;
}

/* ---------- Marquee ---------- */

function Marquee({ still }) {
  const items = ['Round Robin', 'Fair share', 'Shortest job first', 'Priority with aging', 'Multilevel feedback', 'First come, first served'];
  const row = copy => items.map((text, i) => <span key={`${copy}${i}`} className="lp-marquee-item">{text}
    <img src={tile(i * 4 + 1)} alt="" /><img src={tile(i * 4 + 2)} alt="" /></span>);
  return <section className="lp-wrap lp-3d" aria-label="Scheduling policies">
    <Fly className="lp-marquee" still={still} offset={['start 1', 'start 0.6']} from={{ rotateX: 70, rotate: -6, y: 120, scale: 0.85, opacity: 0 }}>
      <div className="lp-marquee-track" aria-hidden="true">{row('a')}{row('b')}</div>
      <span className="lp-visually-hidden">{items.join(', ')}</span>
    </Fly>
  </section>;
}

export default function Landing({ state, setPage }) {
  const still = useReducedMotion();
  const open = page => event => { event.preventDefault(); setPage(page); };
  const empty = !state.total;
  const watch = event => { event.preventDefault(); document.getElementById('lp-engine')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); };

  return <div className="lp">
    <div className="lp-page">
      <header className="lp-nav">
        <a className="lp-logo" href="#home" onClick={open('home')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12 3 5h9zM12 12l7-9v9zM12 12l-5 9v-9z" /></svg>KernelX Pro
        </a>
        <nav aria-label="Pages">
          <a href="#dashboard" onClick={open('dashboard')}>Overview</a>
          <a href="#lp-engine" onClick={watch}><i className="lp-live-dot" />Live engine</a>
          <a href="#multicore" onClick={open('multicore')}>Multi-core</a>
          <a href="#duel" onClick={open('duel')}>Duel</a>
          <a href="#performance" onClick={open('performance')}>Performance</a>
          <a href="#lab" onClick={open('lab')}>Lab</a>
        </nav>
        <div className="lp-nav-icons">
          <a href="#tree" onClick={open('tree')} aria-label="Scheduler Inspector"><Icon name="tree" size={16} /></a>
          <a href="#dashboard" onClick={open('dashboard')} aria-label="Open the dashboard"><Icon name="dashboard" size={16} /></a>
        </div>
      </header>

      <main>
        <Hero open={open} watch={watch} still={still} />
        <LiveStage state={state} still={still} empty={empty} />

        <section className="lp-wrap lp-built lp-3d" aria-labelledby="lp-built-title">
          <Fly still={still} from={{ y: 40, rotateX: 50, opacity: 0 }}>
            <h2 id="lp-built-title">Built on <span>the classics.</span></h2>
          </Fly>
          <ul>
            {['C11', 'POSIX threads', 'Red-Black Tree', 'Node.js', 'Express', 'React', 'Vite'].map((name, i) =>
              <Fly as="li" key={name} still={still} offset={staggered(i, 0.03, 1, 0.75)} from={{ y: 50, rotateX: 80, z: -120, opacity: 0 }}>{name}</Fly>)}
          </ul>
        </section>

        <Statement still={still} />
        <Deck open={open} still={still} />
        {!empty && <Policies state={state} still={still} />}
        <Cloud state={state} still={still} />
        <Marquee still={still} />

        <section className="lp-wrap lp-finale lp-3d" aria-label="Get started">
          <Fly as="article" className="lp-final lp-final-engine" still={still} offset={['start 1', 'start 0.55']}
            from={{ x: -160, y: 160, rotateY: 32, rotate: -4, opacity: 0 }}
            style={{ backgroundImage: `url("${art['../assets/landing/engine.svg']}")` }}>
            <span className="lp-small-icon lp-small-icon-light"><Icon name="chip" size={16} /></span>
            <h2>Meet <span>the engine</span></h2>
            <p>Six policies, five data structures, four cores, one clock.</p>
            <a className="lp-pill lp-pill-white" href="#dashboard" onClick={open('dashboard')}>Open the dashboard</a>
          </Fly>
          <Fly as="article" className="lp-final lp-final-duel" still={still} offset={['start 0.95', 'start 0.5']}
            from={{ x: 160, y: 160, rotateY: -32, rotate: 4, opacity: 0 }}
            style={{ backgroundImage: `url("${art['../assets/landing/duel.svg']}")` }}>
            <span className="lp-small-icon"><Icon name="duel" size={16} /></span>
            <h2>Race two <span>policies</span></h2>
            <p>Pick any two schedulers and watch them run the same jobs side by side.</p>
            <a className="lp-pill lp-pill-dark" href="#duel" onClick={open('duel')}>Start a duel</a>
          </Fly>
        </section>
      </main>

      <footer className="lp-foot">
        <span>KernelX Pro</span>
        <span>A CPU scheduling simulator with a C engine, built as a DSA project.</span>
      </footer>
    </div>
  </div>;
}
