/* Shared pieces of the new site look (first used by the landing page): the poster art, the
   scroll-driven 3D helper, chat bubbles, and the top bar and footer that pages outside the old
   workspace shell use. */
import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import '@fontsource-variable/inter-tight';
import './site.css';

const art = import.meta.glob('../assets/landing/**/*.svg', { eager: true, import: 'default' });
export const poster = name => art[`../assets/landing/posters/${name}.svg`];
export const policyPoster = id => poster(`policy-${id.toLowerCase()}`);
const tileList = Object.keys(art).filter(k => k.includes('/tiles/')).sort().map(k => art[k]);
export const tile = i => tileList[i % tileList.length];
export const artwork = name => art[`../assets/landing/${name}.svg`];

export function useMedia(query) {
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

/* Flies its content in from `from` (x, y, z, rotateX, rotateY, rotate, scale, opacity) to rest as it scrolls
   through `offset`. Inside a perspective parent the rotations read as depth. `still` renders it at rest. */
export function Fly({ as = 'div', from = {}, offset = ['start 0.98', 'start 0.6'], still, style, children, ...props }) {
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
export const staggered = (i, step = 0.05, start = 0.98, end = 0.62) => [`start ${start - i * step}`, `start ${end - i * step}`];

export function Bubble({ children, tone = 'blue', className = '' }) {
  return <span className={`site-bubble site-bubble-${tone} ${className}`} aria-hidden="true">{children}</span>;
}

const links = [
  ['dashboard', 'Overview'], ['tree', 'Inspector'], ['lifecycle', 'Lifecycle'], ['timeline', 'Timeline'],
  ['multicore', 'Multi-core'], ['performance', 'Performance'], ['duel', 'Duel'], ['lab', 'Lab'], ['mission', 'Mission']
];

export function SiteNav({ page, setPage }) {
  const open = next => event => { event.preventDefault(); setPage(next); };
  return <header className="site-nav">
    <a className="site-logo" href="#home" onClick={open('home')}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12 3 5h9zM12 12l7-9v9zM12 12l-5 9v-9z" /></svg>KernelX Pro
    </a>
    <nav aria-label="Pages">
      {links.map(([id, label]) => <a key={id} href={`#${id}`} onClick={open(id)} aria-current={page === id ? 'page' : undefined}>{label}</a>)}
    </nav>
  </header>;
}

export function SiteFooter() {
  return <footer className="site-foot">
    <span>KernelX Pro</span>
    <span>A CPU scheduling simulator with a C engine, built as a DSA project.</span>
  </footer>;
}

/* The rounded off-white page on a grey ground, with the top bar and footer. */
export function SitePage({ page, setPage, className = '', children }) {
  return <div className={`site ${className}`}>
    <div className="site-page">
      <SiteNav page={page} setPage={setPage} />
      <main>{children}</main>
      <SiteFooter />
    </div>
  </div>;
}
