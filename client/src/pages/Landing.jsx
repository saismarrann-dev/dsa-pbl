import { useEffect, useState } from 'react';
import { request } from '../services/api.js';
import { colorFor, workloadKey } from '../lib/trace.js';
import '../landing.css';

const policyNames = { FCFS: 'First come, first served', SJF: 'Shortest job first', RR: 'Round Robin', CFS: 'Fair scheduler (CFS)', PRIORITY: 'Priority with aging', MLFQ: 'Multilevel feedback' };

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

function Segment({ s, end, processes }) {
  const width = (s.end - s.start) / end * 100;
  return <span className="lp-seg" title={`P${s.pid}: t=${s.start} to ${s.end}`}
    style={{ left: `${s.start / end * 100}%`, width: `${width}%`, background: colorFor(processes, s.pid) }}>
    {width > 7 ? s.pid : ''}</span>;
}

function CoreRace({ state }) {
  const [cores, setCores] = useState(4);
  const key = JSON.stringify([workloadKey(state), cores]);
  const result = useEngine('/simulation/multicore', { cores, balance: 4, steal: true }, key);
  const run = result?.data;
  const end = Math.max(1, run?.metrics.makespan ?? 1);

  return <section className="lp-race" aria-labelledby="lp-race-title">
    <div className="lp-wrap">
      <h2 id="lp-race-title" className="lp-visually-hidden">Live multicore schedule</h2>
      {result?.error ? <p className="lp-note" role="alert">{result.error}</p>
        : !run ? <p className="lp-note" role="status">Asking the C engine to schedule {cores} cores…</p>
        : <>
          <div className="lp-lanes" key={key} role="img"
            aria-label={`${run.cores} cores finish the workload in ${run.metrics.makespan} time units, ${run.speedup.toFixed(2)} times faster than one core.`}>
            {run.timelines.map((segments, core) =>
              <div className="lp-lane" key={core}>
                <span className="lp-core">Core {core}</span>
                <div className="lp-track">
                  {segments.map((s, i) => <Segment key={i} s={s} end={end} processes={state.processes} />)}
                  {run.events.filter(e => e.kind === 'STEAL' && e.to === core).map((e, i) =>
                    <i key={i} className="lp-steal" style={{ left: `${e.t / end * 100}%` }} title={`Core ${core} stole P${e.pid} from core ${e.from}`} />)}
                </div>
              </div>)}
            <div className="lp-axis"><span>0</span><span>{run.metrics.makespan}</span></div>
            <i className="lp-playhead" aria-hidden="true" />
          </div>
          <div className="lp-readout">
            <div className="lp-cores" role="group" aria-label="Number of cores">
              {[1, 2, 3, 4].map(n => <button type="button" key={n} aria-pressed={cores === n} onClick={() => setCores(n)}>{n}</button>)}
              <span>{cores === 1 ? 'core' : 'cores'}</span>
            </div>
            <dl>
              <div><dt>Finished at</dt><dd>t = {run.metrics.makespan}</dd></div>
              <div><dt>Speedup</dt><dd>{run.speedup.toFixed(2)}×</dd></div>
              <div><dt>Work stolen</dt><dd>{run.metrics.steals}</dd></div>
              <div><dt>Engine threads</dt><dd>{run.threads} of {run.hostCpus} CPUs</dd></div>
            </dl>
          </div>
        </>}
    </div>
  </section>;
}

function PolicyRace({ state }) {
  const result = useEngine('/simulation/comparison', undefined, workloadKey(state));
  const runs = result?.data?.comparison;
  if (result?.error) return <p className="lp-note" role="alert">{result.error}</p>;
  if (!runs) return <p className="lp-note" role="status">Running six policies…</p>;
  const end = Math.max(...runs.map(r => r.time), 1);
  const best = Math.min(...runs.map(r => r.metrics.waiting));
  return <div className="lp-policies">
    <div className="lp-policy lp-policy-head" aria-hidden="true"><span /><span /><span>Avg wait</span></div>
    {runs.map(r => <div className="lp-policy" key={r.algorithm}>
      <span className="lp-policy-name">{policyNames[r.algorithm] ?? r.algorithm}</span>
      <div className="lp-track lp-track-thin" role="img" aria-label={`${policyNames[r.algorithm]}: finishes at ${r.time}, average wait ${r.metrics.waiting.toFixed(1)}`}>
        {r.timeline.filter(s => s.pid > 0).map((s, i) => <Segment key={i} s={s} end={end} processes={state.processes} />)}
      </div>
      <span className={`lp-wait${r.metrics.waiting === best ? ' lp-best' : ''}`}>{r.metrics.waiting.toFixed(1)}</span>
    </div>)}
  </div>;
}

export default function Landing({ state, setPage }) {
  const open = page => event => { event.preventDefault(); setPage(page); };
  const empty = !state.total;

  return <div className="lp">
    <header className="lp-wrap lp-top">
      <span className="lp-brand">KernelX Pro</span>
      <a className="lp-button lp-button-quiet" href="#dashboard" onClick={open('dashboard')}>Open the dashboard</a>
    </header>

    <main>
      <div className="lp-wrap lp-hero">
        <h1>Watch a CPU scheduler decide.</h1>
        <p className="lp-lead">KernelX Pro runs real scheduling policies in a C engine and draws every decision as it happens. Below, {empty ? 'the engine is waiting for a workload' : `${state.total} processes are being split across cores, each core on its own thread`}.</p>
      </div>

      {empty ? <div className="lp-wrap"><p className="lp-note">The workload is empty. Open the dashboard and load a preset to see it scheduled here.</p></div>
        : <CoreRace state={state} />}

      {!empty && <section className="lp-wrap lp-section" aria-labelledby="lp-policies-title">
        <div className="lp-section-text">
          <h2 id="lp-policies-title">Same jobs, six schedules.</h2>
          <p>Every policy gets a fresh copy of the same workload. The bars show who held the CPU and when; the number is the average time a process spent waiting. Lower is better, and the best one is marked.</p>
        </div>
        <PolicyRace state={state} />
      </section>}

      <section className="lp-wrap lp-section" aria-labelledby="lp-tour-title">
        <div className="lp-section-text">
          <h2 id="lp-tour-title">Nine ways to look inside.</h2>
          <p>Each view reads the same engine. Pick one to jump straight in.</p>
        </div>
        <ul className="lp-tour">
          {tour.map(([page, title, text]) => <li key={page}>
            <a href={`#${page}`} onClick={open(page)}><strong>{title}</strong><span>{text}</span></a>
          </li>)}
        </ul>
      </section>

      <section className="lp-wrap lp-end">
        <p>Six policies, five data structures, four cores, one clock.</p>
        <a className="lp-button" href="#dashboard" onClick={open('dashboard')}>Open the dashboard</a>
      </section>
    </main>
  </div>;
}
