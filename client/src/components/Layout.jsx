import Icon from './Icon.jsx';
import '../wayfind.css';

export const pages = [
  ['dashboard', 'Overview', 'dashboard'],
  ['tree', 'Scheduler Inspector', 'tree'],
  ['lifecycle', 'Process Lifecycle', 'cycle'],
  ['timeline', 'CPU Timeline', 'timeline'],
  ['multicore', 'Multi-core', 'cores'],
  ['performance', 'Performance', 'chart'],
  ['lab', 'Data Structure Lab', 'layers'],
  ['mission', 'Mission Control', 'chip']
];

export default function Layout({ page, setPage, state, children }) {
  const wayfind = page === 'dashboard' || page === 'tree';
  return <div className={`shell${wayfind ? ' wayfind-shell' : ''}`}>
    <aside className="sidebar">
      <button type="button" className="brand" onClick={() => setPage('dashboard')}>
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
        <div>C scheduling engine<small>Single CPU, simulated time</small></div>
      </div>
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
