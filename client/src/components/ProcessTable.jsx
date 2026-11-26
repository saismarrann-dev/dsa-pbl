import { useMemo, useState } from 'react';
import Icon from './Icon.jsx';

const columns = [
  ['pid', 'Process'], ['arrival', 'Arrival'], ['burst', 'Burst'],
  ['remaining', 'Remaining'], ['weight', 'Weight'], ['priority', 'Priority'],
  ['response', 'Response'], ['completion', 'Finish'], ['waiting', 'Waiting'], ['turnaround', 'Turnaround'], ['state', 'State']
];

export default function ProcessTable({ processes, editable, edit, remove, busy }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [sort, setSort] = useState({ key: 'pid', direction: 1 });
  const rows = useMemo(() => processes.filter(p =>
    (filter === 'ALL' || p.state === filter) && `P${p.pid} ${p.name}`.toLowerCase().includes(query.toLowerCase())
  ).sort((a, b) => {
    const first = a[sort.key], second = b[sort.key];
    if (first === null || second === null) return Number(first === null) - Number(second === null);
    return sort.direction * (typeof first === 'string' ? first.localeCompare(second) : first - second);
  }), [processes, filter, query, sort]);

  return <section className="panel process-panel">
    <div className="panel-heading toolbar">
      <div><h2>Process workload <span className="count">{processes.length}</span></h2><p>Use the pencil to edit a process’s priority, burst, or other inputs.</p></div>
      <div className="actions">
        <label className="search"><Icon name="search" size={15} /><input type="search" aria-label="Search processes" placeholder="Search processes" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <select aria-label="Filter by state" value={filter} onChange={e => setFilter(e.target.value)}>
          {['ALL', 'NEW', 'READY', 'RUNNING', 'BLOCKED', 'COMPLETED'].map(value =>
            <option key={value} value={value}>{value === 'ALL' ? 'All states' : value}</option>)}
        </select>
      </div>
    </div>
    <div className="table-scroll">
      <table>
        <thead><tr>{columns.map(([key, title]) =>
          <th key={key} scope="col" aria-sort={sort.key === key ? (sort.direction > 0 ? 'ascending' : 'descending') : 'none'}>
            <button type="button" onClick={() => setSort({ key, direction: sort.key === key ? -sort.direction : 1 })}>{title}<Icon name="sort" size={12} /></button>
          </th>)}<th scope="col">Actions</th></tr></thead>
        <tbody>{rows.map(p => <tr key={p.pid}>
          <td><span className="process-cell"><code>P{p.pid}</code><span>{p.name}</span></span></td>
          {columns.slice(1, -1).map(([key]) => <td key={key} className="numeric">{p[key] ?? '—'}</td>)}
          <td><span className={`tag ${p.state.toLowerCase()}`}><i />{p.state}</span></td>
          <td><div className="row-actions"><button type="button" className="icon-button" disabled={busy} aria-label={`Edit P${p.pid}`} title="Edit process" onClick={() => edit(p)}><Icon name="edit" size={15} /></button>
            {editable && <button type="button" className="icon-button" disabled={busy} aria-label={`Delete P${p.pid}`} onClick={() => remove(p.pid)}><Icon name="delete" size={15} /></button>}</div></td>
        </tr>)}
        {!rows.length && <tr><td className="empty" colSpan={columns.length + 1}>{processes.length ? 'No processes match these filters.' : 'Add a process or load the sample workload.'}</td></tr>}</tbody>
      </table>
    </div>
  </section>;
}
