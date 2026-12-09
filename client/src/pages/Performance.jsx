import { memo, useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { request } from '../services/api.js';
import { colorFor } from '../lib/trace.js';
import { Fly, policyPoster, staggered } from '../site/kit.jsx';
import { Intro, algorithms } from './Dashboard.jsx';
import Icon from '../components/Icon.jsx';
import PolicyGanttRace from '../charts/PolicyGanttRace.jsx';
import { CompletionChart, CpuTimeChart, formatMetric, ProcessChart, SummaryChart } from '../charts/ComparisonCharts.jsx';
import { policyColors, processComparison, processMetrics, summarize, summaryMetrics } from '../charts/comparisonData.js';

const policyLabel = policy => policy === 'PRIORITY' ? 'Priority' : policy;
const allPolicies = Object.keys(policyColors);

function exportCsv(runs) {
  const header = ['Policy', 'PID', 'Process', 'Arrival', 'CPU burst', 'Weight', 'Priority', 'I/O duration', 'Waiting', 'Response', 'Turnaround', 'Completion', 'Dispatches'];
  const cells = runs.flatMap(row => row.processes.map(p => [
    row.algorithm, p.pid, p.name, p.arrival, p.burst, p.weight, p.priority,
    p.ioTime, p.waiting, p.response, p.turnaround, p.completion, p.dispatches
  ]));
  const csv = [header, ...cells].map(row => row.map(cell => {
    const safe = typeof cell === 'string' && /^[=+@\-]/.test(cell) ? "'" + cell : String(cell);
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'kernelx-comparison.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* The best value in a column, or null when every policy ties. */
function bestOf(data, metric) {
  if (!metric.better || data.length < 2) return null;
  const values = data.map(row => row.metrics[metric.key]);
  const best = metric.better === 'high' ? Math.max(...values) : Math.min(...values);
  return values.every(value => value === best) ? null : best;
}

function MetricTable({ data }) {
  return <section className="panel pf-table">
    <div className="panel-heading"><h2>Exact values</h2><p>Aggregate metrics for the selected policies. The best value in each column is marked.</p></div>
    <div className="table-scroll"><table>
      <thead><tr><th scope="col">Policy</th><th scope="col">Elapsed</th>
        {summaryMetrics.map(metric => <th key={metric.key} scope="col">{metric.title}</th>)}</tr></thead>
      <tbody>{data.map(row => <tr key={row.algorithm}>
        <th scope="row"><span className="pf-row-name"><img src={policyPoster(row.algorithm)} alt="" />{algorithms[row.algorithm]}</span></th><td>{row.time}</td>
        {summaryMetrics.map(metric => {
          const isBest = bestOf(data, metric) === row.metrics[metric.key];
          return <td className={`numeric${isBest ? ' pf-best-cell' : ''}`} key={metric.key}>
            <span>{formatMetric(row.metrics[metric.key])}{metric.unit === '%' ? '%' : ''}</span>
            {isBest && <span className="site-visually-hidden"> (best)</span>}
          </td>;
        })}
      </tr>)}</tbody>
    </table></div>
  </section>;
}

/* The six policies as a price table: each card shows the average wait and the run's timeline, the
   lowest wait is tilted orange, and pressing a card hides or shows that policy in every chart below. */
function PolicyBoard({ state, allRuns, visible, toggle, still }) {
  const byPolicy = Object.fromEntries(allRuns.map(run => [run.algorithm, run]));
  const sorted = [...allRuns].sort((a, b) => a.metrics.waiting - b.metrics.waiting);
  const best = sorted.length > 1 && sorted[0].metrics.waiting < sorted.at(-1).metrics.waiting ? sorted[0] : null;
  const worst = sorted.at(-1);
  const end = Math.max(1, ...allRuns.map(run => run.time));
  return <section className="pf-board site-3d" aria-labelledby="pf-board-title">
    <Fly className="pf-board-text" still={still} from={{ y: 60, rotateX: 40, opacity: 0 }}>
      <span className="site-small-icon"><Icon name="chart" size={16} /></span>
      <h2 id="pf-board-title">Six schedules. <span>Lowest wait wins.</span></h2>
      <p>{best && worst
        ? `${policyLabel(best.algorithm)} keeps processes waiting ${best.metrics.waiting > 0 ? `${(worst.metrics.waiting / best.metrics.waiting).toFixed(1)}× less` : 'far less'} than ${policyLabel(worst.algorithm)} on this workload.`
        : 'The number on each card is the average time a process spent waiting. Lower is better.'}</p>
      <ul className="pf-facts">
        <li><b>{state.total}</b> processes</li>
        <li><b>{allPolicies.length}</b> policies</li>
        <li><b>{state.quantum}</b> CPU units per slice for RR / CFS</li>
      </ul>
      <p className="pf-hint">Press a card to hide or show that policy in the charts below.</p>
    </Fly>
    <div className="pf-plans" role="group" aria-label="Policies shown">
      {allPolicies.map((policy, i) => {
        const run = byPolicy[policy];
        const on = visible.includes(policy);
        const isBest = run && run === best;
        const [whole, frac] = run ? run.metrics.waiting.toFixed(1).split('.') : ['–', null];
        return <Fly as="button" type="button" key={policy} still={still}
          className={`pf-plan${isBest ? ' is-best' : ''}${on ? '' : ' is-off'}`}
          offset={staggered(i, 0.04, 1, 0.66)} from={{ rotateY: -80, rotateX: 20, y: 80, z: -200, opacity: 0 }}
          aria-pressed={on} disabled={visible.length === 1 && on} onClick={() => toggle(policy)}
          aria-label={`${algorithms[policy]}${run ? `, average wait ${formatMetric(run.metrics.waiting)}` : ''}${isBest ? ', lowest wait' : ''}`}>
          <span className="pf-plan-top">
            <img src={policyPoster(policy)} alt="" draggable="false" />
            <span className="pf-plan-name">{policyLabel(policy)}<small>{algorithms[policy]}</small></span>
          </span>
          {isBest && <span className="pf-plan-tag" aria-hidden="true">Best</span>}
          <span className="pf-plan-num" aria-hidden="true"><b>{whole}</b>{frac && <small>.{frac}</small>}</span>
          <span className="pf-plan-bar" aria-hidden="true">
            {run?.timeline.filter(s => s.pid > 0).map((s, j) => <i key={j}
              style={{ left: `${s.start / end * 100}%`, width: `${(s.end - s.start) / end * 100}%`, background: colorFor(state.processes, s.pid) }} />)}
          </span>
          <span className="pf-plan-foot" aria-hidden="true">{run ? `Average wait · ends t = ${run.time}` : 'Running…'}
            <em>{on ? 'Shown' : 'Hidden'}</em></span>
        </Fly>;
      })}
    </div>
  </section>;
}

function SectionHead({ title, grey, text, still, children, className = '' }) {
  return <Fly as="header" className={`pf-head ${className}`} still={still} from={{ y: 50, rotateX: 35, opacity: 0 }}>
    <div><h2>{title} <span>{grey}</span></h2>{text}</div>
    {children}
  </Fly>;
}

function workloadKey(state) {
  return JSON.stringify([state.quantum, state.processes.map(p =>
    [p.pid, p.name, p.arrival, p.burst, p.priority, p.weight, p.blockAt, p.ioTime])]);
}

function Performance({ state }) {
  const still = useReducedMotion();
  const [report, setReport] = useState(null);
  const [visible, setVisible] = useState(allPolicies);
  const [process, setProcess] = useState('all');
  const [refresh, setRefresh] = useState(0);
  const workload = workloadKey(state);
  const current = report?.workload === workload && report?.refresh === refresh ? report : null;

  useEffect(() => {
    if (!state.total) return;
    const abort = new AbortController();
    request('/simulation/comparison', 'GET', undefined, abort.signal)
      .then(data => setReport({ workload, refresh, runs: data.comparison }))
      .catch(error => { if (!abort.signal.aborted) setReport({ workload, refresh, error: error.message }); });
    return () => abort.abort();
  }, [workload, refresh, state.total]);

  const runs = (current?.runs ?? []).filter(run => visible.includes(run.algorithm));
  const summary = runs.map(run => ({ ...run, metrics: summarize(run) }));
  const selected = state.processes.some(p => String(p.pid) === process) ? process : 'all';
  const processData = processComparison(runs, selected);
  const allProcessData = selected === 'all' ? processData : processComparison(runs, 'all');
  const policies = runs.map(run => run.algorithm);
  const toggle = policy => setVisible(old => old.includes(policy)
    ? (old.length === 1 ? old : old.filter(item => item !== policy))
    : [...old, policy]);

  return <>
    <Intro title="Policy comparison" description="Compare how the same jobs run under different scheduling policies.">
      <button className="button" type="button" disabled={!state.total || !current} onClick={() => setRefresh(value => value + 1)}><Icon name="reset" /> Recompute</button>
      <button className="button primary" type="button" disabled={!runs.length} onClick={() => exportCsv(runs)}><Icon name="download" /> Export CSV</button>
    </Intro>
    <PolicyBoard state={state} allRuns={current?.runs ?? []} visible={visible} toggle={toggle} still={still} />
    {current?.error && <p role="alert" className="error banner">{current.error}</p>}
    {runs.length ? <>
      <PolicyGanttRace runs={runs} processes={state.processes} policyLabel={policyLabel} />
      <section className="analytics-section pf-section site-3d">
        <SectionHead still={still} title="Workload outcomes." grey="Latency, efficiency, fairness."
          text={<p>Nine measures from the same runs. Each card names the policy that does best on it.</p>} />
        <div className="analytics-grid">
          {summaryMetrics.map(metric => <SummaryChart key={metric.key} metric={metric} data={summary} policyLabel={policyLabel} />)}
        </div>
      </section>
      <section className="analytics-section pf-section site-3d">
        <SectionHead still={still} className="toolbar process-chart-heading" title="Per-process outcomes." grey="Who paid for each schedule."
          text={<p role="status">{selected === 'all'
            ? `Showing all ${processData.length} processes`
            : `Showing ${processData[0]?.pid} · ${processData[0]?.name}`}</p>}>
          <label>Filter by process<select value={selected} onChange={event => setProcess(event.target.value)}>
            <option value="all">All processes</option>
            {state.processes.map(p => <option key={p.pid} value={p.pid}>P{p.pid} · {p.name}</option>)}
          </select></label>
        </SectionHead>
        <div className="analytics-grid process-charts">
          {processMetrics.map(metric => <ProcessChart key={metric.key} metric={metric} data={processData}
            focused={selected !== 'all'} max={Math.max(1, ...allProcessData.flatMap(row =>
              policies.map(policy => row[policy][metric.key])))} policies={policies} policyLabel={policyLabel} />)}
        </div>
      </section>
      <section className="analytics-section pf-section site-3d">
        <SectionHead still={still} title="Execution over time." grey="When work finishes."
          text={<p>See when jobs complete and how much of each run the CPU spends idle.</p>} />
        <div className="analytics-grid execution-charts">
          <CompletionChart runs={runs} policyLabel={policyLabel} />
          <CpuTimeChart runs={runs} policyLabel={policyLabel} />
        </div>
      </section>
      <MetricTable data={summary} />
    </> : !current?.error && <p className="panel empty tall-empty" role="status">
      {state.total ? 'Running the workload under all six policies…' : 'Add a process or load a workload preset to compare policies.'}
    </p>}
  </>;
}

export default memo(Performance, (previous, next) => workloadKey(previous.state) === workloadKey(next.state));
