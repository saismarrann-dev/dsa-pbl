import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Intro, algorithms } from './Dashboard.jsx';
import TreeVisualizer from '../visualizers/TreeVisualizer.jsx';
import CollectionView from '../visualizers/CollectionViews.jsx';
import { request } from '../services/api.js';
import { policyPoster, tile } from '../site/kit.jsx';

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
/* Site-look extras for each structure: card colour, art, and the headline cost shown big. */
const looks = {
  tree: { tone: 'cobalt', art: policyPoster('CFS'), big: 'O(log n)', ops: 'insert, delete, search' },
  heap: { tone: 'orange', art: policyPoster('SJF'), big: 'O(log n)', ops: 'insert and extract' },
  future: { tone: 'yellow', art: policyPoster('PRIORITY'), big: 'O(log n)', ops: 'insert and extract' },
  hash: { tone: 'pink', art: tile(7), big: 'O(1)', ops: 'expected lookup' },
  queue: { tone: 'lime', art: policyPoster('FCFS'), big: 'O(1)', ops: 'enqueue and dequeue' },
  circular: { tone: 'purple', art: policyPoster('RR'), big: 'O(1)', ops: 'enqueue and dequeue' }
};
const actionLabels = { insert: 'Insert', delete: 'Delete', search: 'Search', extract: 'Extract', peek: 'Peek' };

export default function Lab({ state }) {
  const [kind, setKind] = useState(() => liveKind[state.algorithm]);
  const [mode, setMode] = useState('live');
  const [example, setExample] = useState(null);
  const [sandbox, setSandbox] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeError, setNoticeError] = useState(false);
  const still = useReducedMotion();
  const active = kinds[kind];
  const look = looks[kind];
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

  const counts = Object.entries(source?.structures.counts[kind] ?? {});
  const flip = still ? {} : { initial: { opacity: 0, rotateY: -70, x: 40 }, animate: { opacity: 1, rotateY: 0, x: 0 },
    transition: { type: 'spring', stiffness: 120, damping: 18 } };

  return <>
    <Intro title="Data structure lab" description="Inspect the current run, load a worked example, or try operations in the sandbox." />
    <div className="lb">
      <div className="lb-picker" role="group" aria-label="Data structure">{Object.entries(kinds).map(([id, item], i) =>
        <motion.button key={id} type="button" className={`lb-pick lb-tone-${looks[id].tone}`} aria-pressed={id === kind} onClick={() => chooseKind(id)}
          initial={still ? false : { opacity: 0, y: 60, rotateX: 40, rotateY: -20 }} animate={{ opacity: 1, y: 0, rotateX: 0, rotateY: 0 }}
          transition={{ type: 'spring', stiffness: 110, damping: 16, delay: still ? 0 : 0.15 + i * 0.07 }}>
          <img src={looks[id].art} alt="" draggable="false" />
          <span className="lb-pick-uses">{item.uses}</span>
          <strong>{item.name}</strong>
          <span className="lb-pick-big" aria-hidden="true">{looks[id].big}</span>
        </motion.button>)}</div>

      <div className="lb-grid">
        <section className="panel lb-stage" aria-labelledby="lb-stage-title">
          <div className="lb-stage-head">
            <div>
              <h2 id="lb-stage-title">{active.name} <span>{active.uses}</span></h2>
              <p className="lb-count"><b>{itemCount}</b> {itemCount === 1 ? 'item' : 'items'} in {mode === 'live' ? 'the live run' : mode === 'example' ? 'the example' : 'the sandbox'}</p>
            </div>
            <div className="segmented lb-source" aria-label="Data source">
              <button type="button" disabled={busy} aria-pressed={mode === 'live'} onClick={() => { setMode('live'); setNotice(''); }}>Live</button>
              <button type="button" disabled={busy} aria-pressed={mode === 'example'} onClick={() => { setMode('example'); setNotice(''); }}>Example</button>
              <button type="button" disabled={!active.ops.length || busy} aria-pressed={mode === 'sandbox'} onClick={() => { setMode('sandbox'); setNotice(''); }}>Sandbox</button>
            </div>
          </div>
          {mode === 'sandbox' && <form className="lab-controls lb-sandbox" key={kind}
            onSubmit={event => { event.preventDefault(); interact(event.nativeEvent.submitter?.value ?? 'insert', event.currentTarget); }}>
            <div className="actions lb-fields">
              <label>PID<input name="pid" type="number" min="1" max="999999" defaultValue="1" required /></label>
              {['tree', 'heap'].includes(kind) && <label>{kind === 'tree' ? 'Virtual runtime' : 'Heap key'}<input name="key" type="number" min="0" max="4096" defaultValue="0" required /></label>}
            </div>
            <div className="actions lb-ops">{active.ops.map(action =>
              <button className={`button ${action === 'insert' ? 'primary' : ''}`} key={action} value={action} type="submit"
                formNoValidate={['peek', 'extract'].includes(action)} disabled={busy || !sandbox}>{actionLabels[action]}</button>)}
              <button className="button subtle" type="button" disabled={busy || !sandbox} onClick={() => interact('reset')}>Reset lab</button>
            </div>
            {notice && <p role={noticeError ? 'alert' : 'status'} className={noticeError ? 'error lb-bubble lb-bubble-error' : 'lab-notice lb-bubble'}>{notice}</p>}
          </form>}
          {mode === 'example' && <p className="lab-context lb-note">Sample workload · {algorithms[examplePolicy]} · time 0</p>}
          {mode === 'example' && notice && <p className="lab-context lb-note error" role="alert">{notice}</p>}
          {mode === 'live' && (liveUnavailable || !itemCount) && <div className="lab-context toolbar lb-note lb-note-yellow">
            <p>{liveUnavailable
              ? `${active.name} is used by ${algorithms[policy]}. The current run uses ${algorithms[state.algorithm]}.`
              : kind === 'future' ? 'There are no upcoming arrivals or I/O wake-ups.'
              : kind === 'hash' ? 'The workload has no registered processes.'
              : 'No jobs are waiting for CPU time at this step. Running and blocked jobs are outside the ready set.'}</p>
            <button type="button" className="button primary" onClick={() => { setMode('example'); setNotice(''); }}>View example</button>
          </div>}
          {!liveUnavailable && <div className={`lb-view lb-view-${kind}`}>{source ? (kind === 'tree' ? <TreeVisualizer key={mode} state={source} replay /> :
            <CollectionView kind={kind} structures={source.structures} />) : <p className="empty">Loading structure…</p>}</div>}
        </section>

        <aside className="lb-side" aria-label="Implementation">
          <section className={`panel lb-cost lb-tone-${look.tone}`} aria-labelledby="lb-cost-title">
            <motion.div key={kind} className="lb-flip" {...flip}>
              <h3 id="lb-cost-title">Time complexity</h3>
              <p className="lb-cost-big">{look.big}</p>
              <p className="lb-cost-ops">for {look.ops}</p>
              <p>{active.complexity}</p>
              <img src={look.art} alt="" draggable="false" />
            </motion.div>
          </section>
          <section className="panel lb-counts" aria-labelledby="lb-counts-title">
            <h3 id="lb-counts-title">Operation counts</h3>
            {counts.length ? <dl>{counts.map(([name, value]) =>
              <div key={name}><dt>{name}</dt><dd className="numeric">{value}</dd></div>)}</dl>
              : <p>No operations recorded yet.</p>}
          </section>
          <section className="panel lb-info" aria-labelledby="lb-info-title">
            <h3 id="lb-info-title">How it works</h3>
            <p>{active.info}</p>
          </section>
        </aside>
      </div>
    </div>
  </>;
}
