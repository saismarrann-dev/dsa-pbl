import { useEffect, useState } from 'react';
import { Intro, algorithms } from './Dashboard.jsx';
import TreeVisualizer from '../visualizers/TreeVisualizer.jsx';
import CollectionView from '../visualizers/CollectionViews.jsx';
import { request } from '../services/api.js';

const kinds = {
  tree: { name: 'Red-Black Tree', uses: 'CFS ready set', info: 'A balanced search tree keeps runnable processes ordered by (virtual runtime, PID). Rotations and recoloring restore its invariants.',
    complexity: 'Insert, delete, search, and minimum lookup O(log n). In-order traversal O(n).', ops: ['insert', 'search', 'delete', 'peek', 'extract'] },
  heap: { name: 'Min heap', uses: 'SJF ready set', info: 'A binary heap uses array indices to represent parent–child relationships. The shortest available CPU burst is at its root.',
    complexity: 'Insert and extract O(log n). Peek O(1).', ops: ['insert', 'peek', 'extract'] },
  future: { name: 'Event heap', uses: 'Arrivals and wake-ups', info: 'This min heap keeps the next timestamp at its root. Events with the same timestamp leave in insertion order.',
    complexity: 'Insert and extract O(log n). Peek O(1).', ops: [] },
  hash: { name: 'Hash table', uses: 'Process registry', info: 'PID modulo 17 selects a bucket. Colliding entries are linked in a chain. Try P1 and P18 in the sandbox.',
    complexity: 'Expected O(1) with a bounded load factor and well-distributed PIDs. Worst-case O(n).', ops: ['insert', 'search', 'delete'] },
  queue: { name: 'Queue', uses: 'FCFS ready set', info: 'A linked FIFO queue dispatches from its front and adds new arrivals at its tail.',
    complexity: 'Enqueue, dequeue, and peek O(1). Traversal O(n).', ops: ['insert', 'peek', 'extract'] },
  circular: { name: 'Circular queue', uses: 'Round Robin ready set', info: 'A ring buffer uses modular indexing so its front can wrap around and reuse freed slots.',
    complexity: 'Enqueue, dequeue, and peek O(1). Traversal O(n).', ops: ['insert', 'peek', 'extract'] }
};
const policies = { tree: 'CFS', heap: 'SJF', queue: 'FCFS', circular: 'RR' };
const liveKind = { CFS: 'tree', SJF: 'heap', FCFS: 'queue', RR: 'circular', PRIORITY: 'future', MLFQ: 'circular' };
const actionLabels = { insert: 'Insert', delete: 'Delete', search: 'Search', extract: 'Extract', peek: 'Peek' };

export default function Lab({ state }) {
  const [kind, setKind] = useState(() => liveKind[state.algorithm]);
  const [mode, setMode] = useState('live');
  const [example, setExample] = useState(null);
  const [sandbox, setSandbox] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeError, setNoticeError] = useState(false);
  const active = kinds[kind];
  const policy = policies[kind];
  const examplePolicy = policy ?? 'CFS';
  const source = mode === 'live' ? state : mode === 'sandbox' ? sandbox
    : example?.policy === examplePolicy ? example.state : null;
  const liveUnavailable = mode === 'live' && policy && policy !== state.algorithm;
  const itemCount = !source ? 0 : {
    tree: source.tree.nodes.length,
    heap: source.structures.heap.length,
    future: source.structures.future.length,
    queue: source.structures.queue.length,
    circular: source.structures.circular.items.length,
    hash: source.structures.hash.reduce((total, bucket) => total + bucket.length, 0)
  }[kind];

  useEffect(() => {
    if (mode !== 'example') return;
    const abort = new AbortController();
    request(`/lab/example/${examplePolicy}`, 'GET', undefined, abort.signal)
      .then(data => setExample({ policy: examplePolicy, state: data }))
      .catch(error => {
        if (!abort.signal.aborted) { setNotice(error.message); setNoticeError(true); }
      });
    return () => abort.abort();
  }, [mode, examplePolicy]);


  useEffect(() => {
    if (mode !== 'sandbox') return;
    const abort = new AbortController();
    request('/lab', 'GET', undefined, abort.signal).then(setSandbox).catch(error => {
      if (!abort.signal.aborted) { setNotice(error.message); setNoticeError(true); }
    });
    return () => abort.abort();
  }, [mode]);

  async function interact(action, form) {
    setBusy(true);
    setNotice('');
    try {
      const fields = form ? new FormData(form) : null;
      const payload = { kind, action, pid: Number(fields?.get('pid') || 0), key: Number(fields?.get('key') || 0) };
      const response = await request('/lab', 'POST', payload);
      setSandbox(response);
      setNotice(response.message);
      setNoticeError(false);
    } catch (error) { setNotice(error.message); setNoticeError(true); }
    finally { setBusy(false); }
  }

  function chooseKind(id) {
    setKind(id);
    setNotice('');
    if (mode === 'sandbox' && kinds[id].ops.length) return;
    setMode(policies[id] && policies[id] !== state.algorithm ? 'example' : 'live');
  }

  return <>
    <Intro title="Data structure lab" description="Inspect the current run, load a worked example, or try operations in the sandbox." />
    <div className="tabs" aria-label="Data structure">{Object.entries(kinds).map(([id, item]) =>
      <button key={id} type="button" aria-pressed={id === kind} onClick={() => chooseKind(id)}>{item.name}</button>)}</div>
    <div className="overview-grid tree-page-grid">
      <section className="panel">
        <div className="panel-heading toolbar">
          <div><h2>{active.name}</h2><p>{active.uses}</p></div>
          <div className="segmented" aria-label="Data source">
            <button type="button" disabled={busy} aria-pressed={mode === 'live'} onClick={() => { setMode('live'); setNotice(''); }}>Live</button>
            <button type="button" disabled={busy} aria-pressed={mode === 'example'} onClick={() => { setMode('example'); setNotice(''); }}>Example</button>
            <button type="button" disabled={!active.ops.length || busy} aria-pressed={mode === 'sandbox'} onClick={() => { setMode('sandbox'); setNotice(''); }}>Sandbox</button>
          </div>
        </div>
        {mode === 'sandbox' && <form className="lab-controls" key={kind}
          onSubmit={event => { event.preventDefault(); interact(event.nativeEvent.submitter?.value ?? 'insert', event.currentTarget); }}>
          <div className="actions">
            <label>PID<input name="pid" type="number" min="1" max="999999" defaultValue="1" required /></label>
            {['tree', 'heap'].includes(kind) && <label>{kind === 'tree' ? 'Virtual runtime' : 'Heap key'}<input name="key" type="number" min="0" max="4096" defaultValue="0" required /></label>}
          </div>
          <div className="actions">{active.ops.map(action =>
            <button className={`button ${action === 'insert' ? 'primary' : ''}`} key={action} value={action} type="submit"
              formNoValidate={['peek', 'extract'].includes(action)} disabled={busy || !sandbox}>{actionLabels[action]}</button>)}
            <button className="button subtle" type="button" disabled={busy || !sandbox} onClick={() => interact('reset')}>Reset lab</button>
          </div>
          {notice && <p role={noticeError ? 'alert' : 'status'} className={noticeError ? 'error' : 'lab-notice'}>{notice}</p>}
        </form>}
        {mode === 'example' && <p className="lab-context">Sample workload · {algorithms[examplePolicy]} · time 0</p>}
        {mode === 'example' && notice && <p className="lab-context error" role="alert">{notice}</p>}
        {mode === 'live' && (liveUnavailable || !itemCount) && <div className="lab-context toolbar">
          <p>{liveUnavailable
            ? `${active.name} is used by ${algorithms[policy]}. The current run uses ${algorithms[state.algorithm]}.`
            : kind === 'future' ? 'There are no upcoming arrivals or I/O wake-ups.'
            : kind === 'hash' ? 'The workload has no registered processes.'
            : 'No jobs are waiting for CPU time at this step. Running and blocked jobs are outside the ready set.'}</p>
          <button type="button" className="button" onClick={() => { setMode('example'); setNotice(''); }}>View example</button>
        </div>}
        {!liveUnavailable && (source ? (kind === 'tree' ? <TreeVisualizer key={mode} state={source} replay /> :
          <CollectionView kind={kind} structures={source.structures} />) : <p className="empty">Loading structure…</p>)}
      </section>
      <aside className="panel run-panel">
        <div className="panel-heading"><h2>Implementation</h2><p>{active.info}</p></div>
        <div className="lab-notes"><h3>Time complexity</h3><p>{active.complexity}</p></div>
        <div className="lab-notes"><h3>Operation counts</h3>
          <dl className="activity-stats">{Object.entries(source?.structures.counts[kind] ?? {}).map(([name, value]) =>
            <div key={name}><dt>{name}</dt><dd className="numeric">{value}</dd></div>)}</dl>
        </div>
      </aside>
    </div>
  </>;
}
