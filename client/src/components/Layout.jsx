import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';

export const pages = [
  ['dashboard', 'Overview', 'dashboard'],
  ['tree', 'Scheduler Inspector', 'tree'],
  ['lifecycle', 'Process Lifecycle', 'cycle'],
  ['timeline', 'CPU Timeline', 'timeline'],
  ['multicore', 'Multi-core', 'cores'],
  ['performance', 'Performance', 'chart'],
  ['duel', 'Scheduler Duel', 'duel'],
  ['lab', 'Data Structure Lab', 'layers'],
  ['mission', 'Mission Control', 'chip']
];

const storageKey = 'kernelx.sidebar.collapsed';

export default function Layout({ page, setPage, state, children }) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(storageKey) === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(storageKey, collapsed ? '1' : '0'); } catch { /* storage unavailable */ }
  }, [collapsed]);

  return <div className={`shell${collapsed ? ' collapsed' : ''}`}>
    <aside className="sidebar">
      <button type="button" className="brand" title="KernelX Pro home" onClick={() => setPage('home')}>
        <span className="brand-icon"><Icon name="chip" size={22} /></span>
        <span>KernelX <b>Pro</b></span>
      </button>
      <nav aria-label="Workspace">
        {pages.map(([id, title, icon]) => <button type="button" title={title} key={id}
          aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>
          <Icon name={icon} /><span>{title}</span>
        </button>)}
      </nav>
      <div className="sidebar-foot">
        <Icon name="chip" size={17} />
        <div>C scheduling engine<small>Simulated time</small></div>
      </div>
      <button type="button" className="sidebar-toggle" aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(value => !value)}>
        <Icon name={collapsed ? 'right' : 'left'} size={16} /><span>Collapse</span>
      </button>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <strong>{pages.find(row => row[0] === page)[1]}</strong>
        <span className="connection"><i className={state ? 'online' : ''} />{state ? 'Engine connected' : 'Connecting to engine'}</span>
      </header>
      <main>{children}</main>
    </div>
  </div>;
}
