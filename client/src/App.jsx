import { lazy, Suspense, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import Layout, { pages } from './components/Layout.jsx';
import ProcessDialog from './components/ProcessDialog.jsx';
import Dashboard from './pages/Dashboard.jsx';
import TreePage from './pages/TreePage.jsx';
import Timeline from './pages/Timeline.jsx';
import Lab from './pages/Lab.jsx';
import Lifecycle from './pages/Lifecycle.jsx';
import Multicore from './pages/Multicore.jsx';
import Landing from './pages/Landing.jsx';
import SiteShell from './site/shell.jsx';
import { useSimulation } from './hooks/useSimulation.js';

const Performance = lazy(() => import('./pages/Performance.jsx'));
const MissionControl = lazy(() => import('./pages/MissionControl.jsx'));
const Duel = lazy(() => import('./pages/Duel.jsx'));
const screens = { dashboard: Dashboard, tree: TreePage, lifecycle: Lifecycle, multicore: Multicore, timeline: Timeline, performance: Performance, duel: Duel, lab: Lab, mission: MissionControl };
const standalone = new Set(['duel']);
/* Workspace pages re-skinned in the site look; the rest keep the original sidebar shell. */
const skinned = new Set(['tree', 'lifecycle', 'timeline', 'multicore', 'performance', 'lab', 'mission']);
/* An empty hash (or #home) opens the landing page; every workspace page has its own hash. */
function currentPage() {
  const hash = window.location.hash.slice(1);
  return pages.some(row => row[0] === hash) ? hash : 'home';
}

export default function App() {
  const [page, selectPage] = useState(currentPage);
  const [dialog, setDialog] = useState(null);
  const { state, error, busy, mutate, refresh } = useSimulation();

  useEffect(() => {
    const update = () => selectPage(currentPage());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  function setPage(next) {
    selectPage(next);
    window.location.hash = next;
    window.scrollTo(0, 0);
  }

  if (page === 'home') return <MotionConfig reducedMotion="user">
    {state ? <Landing state={state} setPage={setPage} />
      : <div className="lp lp-loading"><p className="lp-note" role="status">{error ? 'The engine is unavailable. Start the server and refresh.' : 'Loading the engine…'}</p></div>}
  </MotionConfig>;

  /* Pages already moved to the new site look have their own top bar instead of the workspace shell. */
  if (standalone.has(page)) {
    const Page = screens[page];
    return <MotionConfig reducedMotion="user">
      {state ? <Suspense fallback={<div className="site"><p className="site-loading" role="status">Loading…</p></div>}>
        <Page state={state} setPage={setPage} />
      </Suspense>
        : <div className="lp lp-loading"><p className="lp-note" role="status">{error ? 'The engine is unavailable. Start the server and refresh.' : 'Loading the engine…'}</p></div>}
    </MotionConfig>;
  }

  const Screen = screens[page];
  const occupied = new Set(state?.processes.map(p => p.pid));
  let nextPid = 101;
  while (occupied.has(nextPid)) nextPid++;

  const Shell = skinned.has(page) ? SiteShell : Layout;
  return <MotionConfig reducedMotion="user"><Shell page={page} setPage={setPage} state={state}>
    {error && !dialog && <div role="alert" className="error banner">{error}
      <button type="button" className="button" onClick={() => refresh()}>Refresh</button></div>}
    {state ? <Suspense fallback={<div className="panel loading" role="status">Loading workspace…</div>}>
      <Screen {...{ state, busy, mutate, setPage }} openDialog={() => setDialog({})} editProcess={process => setDialog({ process, rewind: state.status !== 'INITIAL' })} />
    </Suspense> :
      <div className="panel loading" role="status">{error ? 'The engine is unavailable.' : 'Loading simulation state…'}</div>}
    {dialog && <ProcessDialog onClose={() => setDialog(null)} nextPid={nextPid} busy={busy} error={error}
      original={dialog.process} rewind={dialog.rewind} onSave={process => dialog.process
        ? mutate(`/processes/${dialog.process.pid}`, 'PUT', { ...process, rewind: dialog.rewind })
        : mutate('/processes', 'POST', process)} />}
  </Shell></MotionConfig>;
}
