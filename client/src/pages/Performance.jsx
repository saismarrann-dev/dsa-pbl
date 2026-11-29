import { memo, useEffect, useState } from 'react';
import { request } from '../services/api.js';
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

function MetricTable({ data }) {
  return <section className="panel">
    <div className="panel-heading"><h2>Exact values</h2><p>Aggregate metrics for the selected policies.</p></div>
    <div className="table-scroll"><table>
      <thead><tr><th scope="col">Policy</th><th scope="col">Elapsed</th>
        {summaryMetrics.map(metric => <th key={metric.key} scope="col">{metric.title}</th>)}</tr></thead>
      <tbody>{data.map(row => <tr key={row.algorithm}>
        <th scope="row">{algorithms[row.algorithm]}</th><td>{row.time}</td>
        {summaryMetrics.map(metric => <td className="numeric" key={metric.key}>
          {formatMetric(row.metrics[metric.key])}{metric.unit === '%' ? '%' : ''}
        </td>)}
      </tr>)}</tbody>
    </table></div>
  </section>;
}

function workloadKey(state) {
  return JSON.stringify([state.quantum, state.processes.map(p =>
    [p.pid, p.name, p.arrival, p.burst, p.priority, p.weight, p.blockAt, p.ioTime])]);
}

function Performance({ state }) {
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
    <div className="analytics-banner">
      <Intro title="Policy comparison" description="Compare how the same jobs run under different scheduling policies.">
        <button className="button" type="button" disabled={!state.total || !current} onClick={() => setRefresh(value => value + 1)}><Icon name="reset" /> Recompute</button>
        <button className="button primary" type="button" disabled={!runs.length} onClick={() => exportCsv(runs)}><Icon name="download" /> Export CSV</button>
      </Intro>
      <div className="analytics-meta">
        <span><strong>{state.total}</strong> processes</span><span><strong>{allPolicies.length}</strong> policies</span>
        <span><strong>{state.quantum}</strong> CPU units per slice for RR / CFS</span>
      </div>
    </div>
    <section className="panel analytics-filters toolbar" aria-label="Comparison filters">
      <div className="policy-filters" role="group" aria-label="Policies shown">
        {allPolicies.map(policy => <button type="button" key={policy} aria-pressed={visible.includes(policy)}
          disabled={visible.length === 1 && visible.includes(policy)} onClick={() => toggle(policy)}>
          <i style={{ color: policyColors[policy] }} />{policyLabel(policy)}
        </button>)}
      </div>
    </section>
    {current?.error && <p role="alert" className="error banner">{current.error}</p>}
    {runs.length ? <>
      <PolicyGanttRace runs={runs} processes={state.processes} policyLabel={policyLabel} />
      <section className="analytics-section">
        <header><h2>Workload outcomes</h2><p>Compare latency, CPU efficiency, and fairness across policies.</p></header>
        <div className="analytics-grid">
          {summaryMetrics.map(metric => <SummaryChart key={metric.key} metric={metric} data={summary} policyLabel={policyLabel} />)}
        </div>
      </section>
      <section className="analytics-section">
        <header className="toolbar process-chart-heading">
          <div><h2>Per-process outcomes</h2><p role="status">{selected === 'all'
            ? `Showing all ${processData.length} processes`
            : `Showing ${processData[0]?.pid} · ${processData[0]?.name}`}</p></div>
          <label>Filter by process<select value={selected} onChange={event => setProcess(event.target.value)}>
            <option value="all">All processes</option>
            {state.processes.map(p => <option key={p.pid} value={p.pid}>P{p.pid} · {p.name}</option>)}
          </select></label>
        </header>
        <div className="analytics-grid process-charts">
          {processMetrics.map(metric => <ProcessChart key={metric.key} metric={metric} data={processData}
            focused={selected !== 'all'} max={Math.max(1, ...allProcessData.flatMap(row =>
              policies.map(policy => row[policy][metric.key])))} policies={policies} policyLabel={policyLabel} />)}
        </div>
      </section>
      <section className="analytics-section">
        <header><h2>Execution over time</h2><p>See when work finishes and how much of each run the CPU spends idle.</p></header>
        <div className="analytics-grid execution-charts">
          <CompletionChart runs={runs} policyLabel={policyLabel} />
          <CpuTimeChart runs={runs} policyLabel={policyLabel} />
        </div>
      </section>
      <MetricTable data={summary} />
    </> : !current?.error && <p className="panel empty tall-empty" role="status">
      {state.total ? 'Running the workload under all five policies…' : 'Add a process or load a workload preset to compare policies.'}
    </p>}
  </>;
}

export default memo(Performance, (previous, next) => workloadKey(previous.state) === workloadKey(next.state));
