/* The new site look for the workspace pages. SiteShell swaps the old sidebar shell for the site's top bar,
   adds a hero with a poster that tilts toward the pointer, re-skins the page's own panels through
   skin.css (the old components are driven by CSS variables), and flies each panel in with depth as it
   scrolls into view, one after another. */
import { useEffect, useRef } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { Bubble, SiteFooter, SiteNav, poster } from './kit.jsx';
import './skin.css';
/* Each page may add its own styles in pages/<page>.css, scoped under .skin-page-<page>. */
import.meta.glob('./pages/*.css', { eager: true });

export const heroes = {
  dashboard: { eyebrow: 'Overview', title: 'Run a workload,', grey: 'one step at a time.', art: ['dashboard', 'lifecycle', 'tree'],
    text: 'Pick a policy, load a workload, and step the C engine one CPU tick at a time. Every process, queue and decision is on this page.' },
  tree: { eyebrow: 'Scheduler inspector', title: 'See who runs next', grey: 'and why.', art: ['tree', 'performance', 'lab'],
    text: 'The ready set lives in the policy’s own data structure. Step the clock and watch the tree, heap or queue decide.' },
  lifecycle: { eyebrow: 'Process lifecycle', title: 'Every process,', grey: 'five states.', art: ['lifecycle', 'timeline', 'dashboard'],
    text: 'Follow each process from New to Exit, read the kernel’s event log, and guess the next dispatch before it happens.' },
  timeline: { eyebrow: 'CPU timeline', title: 'Who held the CPU,', grey: 'and when.', art: ['timeline', 'lifecycle', 'performance'],
    text: 'Execution, idle gaps and context switches on one clock, with what every other process was doing meanwhile.' },
  multicore: { eyebrow: 'Multi-core', title: 'Four cores,', grey: 'four real threads.', art: ['multicore', 'mission', 'timeline'],
    text: 'The same workload on up to four cores. The C engine runs each core on its own POSIX thread, with placement, balancing and work stealing.' },
  performance: { eyebrow: 'Performance', title: 'Six policies,', grey: 'one workload.', art: ['performance', 'duel', 'dashboard'],
    text: 'Every policy gets a fresh copy of the same jobs. Compare waiting, response, turnaround and fairness side by side.' },
  lab: { eyebrow: 'Data structure lab', title: 'Poke the structures', grey: 'that run the show.', art: ['lab', 'tree', 'multicore'],
    text: 'Inspect the live run, load a worked example, or try operations on the tree, heap, hash table and queues in a sandbox.' },
  mission: { eyebrow: 'Mission control', title: 'The scheduler', grey: 'as a living system.', art: ['mission', 'multicore', 'duel'],
    text: 'Replay any run in 3D, scrub through time, and hear how each policy shares the CPU.' }
};

function TiltStack({ art, still }) {
  const px = useMotionValue(0), py = useMotionValue(0);
  const rx = useSpring(useTransform(py, [-0.5, 0.5], [14, -14]), { stiffness: 120, damping: 14 });
  const ry = useSpring(useTransform(px, [-0.5, 0.5], [-18, 18]), { stiffness: 120, damping: 14 });
  const move = event => {
    if (still) return;
    const box = event.currentTarget.getBoundingClientRect();
    px.set((event.clientX - box.left) / box.width - 0.5);
    py.set((event.clientY - box.top) / box.height - 0.5);
  };
  const reset = () => { px.set(0); py.set(0); };
  return <div className="skin-stage" onPointerMove={move} onPointerLeave={reset} aria-hidden="true">
    <motion.div className="skin-stack" style={still ? undefined : { rotateX: rx, rotateY: ry }}>
      {[...art].reverse().map((name, i, list) => {
        const depth = list.length - 1 - i; // 0 is the front poster
        return <motion.img key={name} src={poster(name)} alt="" draggable="false" className="skin-stack-card"
          initial={still ? false : { opacity: 0, rotateY: -70, x: 160, z: -200 }}
          animate={{ opacity: 1, rotateY: 0, x: depth * 46, y: depth * -18, z: depth * -90, rotate: depth * 6 }}
          transition={{ type: 'spring', stiffness: 90, damping: 16, delay: still ? 0 : 0.1 + (list.length - depth) * 0.08 }} />;
      })}
    </motion.div>
  </div>;
}

/* Flies panels in with depth as they enter the viewport, one after another. New panels that appear
   later (data arriving, tabs switching) are picked up too. */
function useReveal(ref, page, still) {
  useEffect(() => {
    const root = ref.current;
    if (!root || still || !('IntersectionObserver' in window)) return undefined;
    const seen = new WeakSet();
    const io = new IntersectionObserver(entries => {
      entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
        .forEach((entry, i) => {
          entry.target.style.transitionDelay = `${Math.min(i, 6) * 90}ms`;
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    /* Outermost panels fly in one by one; top-level blocks without panels fly in whole. */
    const scan = () => {
      const targets = [...root.querySelectorAll('.panel')].filter(p => !p.parentElement.closest('.panel'));
      for (const child of root.children)
        if (!child.classList.contains('intro') && !child.classList.contains('panel') && !child.querySelector('.panel, dialog') && child.tagName !== 'DIALOG') targets.push(child);
      targets.forEach(el => {
        if (seen.has(el)) return;
        seen.add(el);
        el.classList.add('skin-reveal');
        io.observe(el);
      });
    };
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(root, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [ref, page, still]);
}

export default function SiteShell({ page, setPage, state, children }) {
  const still = useReducedMotion();
  const body = useRef(null);
  const hero = heroes[page];
  useReveal(body, page, still);
  const policy = state?.algorithm?.toLowerCase() ?? 'engine';

  return <div className={`site skin skin-page-${page}`}>
    <div className="site-page">
      <SiteNav page={page} setPage={setPage} />
      <main>
        {hero && <section className="skin-hero site-wrap site-3d" aria-labelledby="skin-title">
          <div className="skin-hero-text">
            <motion.p className="site-eyebrow" initial={still ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>{hero.eyebrow}</motion.p>
            <motion.h1 id="skin-title" initial={still ? false : { opacity: 0, y: 40, rotateX: 50 }} animate={{ opacity: 1, y: 0, rotateX: 0 }}
              transition={{ type: 'spring', stiffness: 90, damping: 16, delay: 0.05 }}>
              {hero.title} <span>{hero.grey}</span>
            </motion.h1>
            <motion.p className="skin-hero-sub" initial={still ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>{hero.text}</motion.p>
            {state && <motion.ul className="skin-hero-facts" initial={still ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
              <li><b>{state.total}</b> processes</li>
              <li><b>{state.algorithm === 'PRIORITY' ? 'Priority' : state.algorithm}</b> policy</li>
              <li><b>t = {state.simulationTime}</b> {state.status === 'COMPLETED' ? 'finished' : state.status === 'INITIAL' ? 'not started' : 'running'}</li>
            </motion.ul>}
          </div>
          <Bubble tone="blue" className="skin-b1">@{policy}</Bubble>
          <Bubble tone="dark" className="skin-b2">@{page}</Bubble>
          <TiltStack art={hero.art} still={still} />
        </section>}
        <div className="skin-body site-wrap" ref={body}>{children}</div>
      </main>
      <SiteFooter />
    </div>
  </div>;
}
