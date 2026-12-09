import { useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { colorFor } from '../lib/trace.js';

const axis = { stroke: 'var(--muted)', tickLine: false, axisLine: false, fontSize: 11 };
const tooltipStyle = { background: '#fff', border: 0, borderRadius: 14, boxShadow: '0 18px 36px -18px rgb(0 0 0 / 0.45)', fontSize: 12, padding: '8px 12px' };

const keyCharts = {
  CFS: { title: 'Virtual runtime race', field: 2, curve: 'linear',
    text: 'CFS always runs the lowest line. A heavier weight makes a line climb more slowly, so that process receives more CPU.' },
  PRIORITY: { title: 'Effective priority (aging)', field: 3, curve: 'stepAfter', readyOnly: true,
    text: 'Lower runs first. Each line drops by one for every five units spent waiting, so no process starves.' },
  SJF: { title: 'Remaining CPU burst', field: 1, curve: 'stepAfter',
    text: 'SJF picks the lowest line among ready processes whenever the CPU becomes free.' },
  FCFS: { title: 'Remaining CPU burst', field: 1, curve: 'stepAfter',
    text: 'Each line falls only while its process holds the CPU. Long early jobs delay everyone behind them (convoy effect).' },
  RR: { title: 'Remaining CPU burst', field: 1, curve: 'stepAfter',
    text: 'Lines fall in short, interleaved slices of the time quantum: every ready process makes regular progress.' },
  MLFQ: { title: 'MLFQ queue level', field: 4, curve: 'stepAfter', reversed: true,
    text: 'Level 0 is the top queue. A line steps down each time its process burns a whole slice, and every line jumps back to 0 at a priority boost.' }
};

export default function TraceCharts({ state, trace, index }) {
  const config = keyCharts[trace.algorithm];
  const now = trace.steps[index].t;
  /* steps[i].waiting is the engine's count of READY processes during step i. */
  const waiting = useMemo(() => trace.steps.slice(0, -1).map((step, i) => ({
    t: step.t, waiting: trace.steps[i + 1].waiting
  })).concat({ t: trace.steps.at(-1).t, waiting: 0 }), [trace]);
  const keys = useMemo(() => trace.steps.map(step => ({
    t: step.t,
    ...Object.fromEntries(trace.pids.map((pid, j) => {
      const row = step.p[j];
      const value = config.readyOnly && row[0] !== 1 ? null : row[config.field];
      return [`P${pid}`, row[0] === 4 && config.field !== 2 ? null : value];
    }))
  })), [trace, config]);

  return <div className="trace-charts">
    <article className="panel comparison-card">
      <header><h3>Ready-queue length</h3><p>Processes waiting in the ready set over the projected run. The dashed line marks the current time.</p></header>
      <div className="chart-plot"><ResponsiveContainer width="100%" height={210}>
        <AreaChart data={waiting} margin={{ top: 12, right: 16, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="t" type="number" domain={[0, 'dataMax']} {...axis} />
          <YAxis allowDecimals={false} {...axis} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={t => `t = ${t}`} formatter={v => [v, 'Waiting']} />
          <Area type="stepAfter" dataKey="waiting" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.18} isAnimationActive={false} />
          <ReferenceLine x={now} stroke="var(--text)" strokeDasharray="3 3" label={{ value: 'now', position: 'top', fontSize: 10, fill: 'var(--muted)' }} />
        </AreaChart>
      </ResponsiveContainer></div>
    </article>
    <article className="panel comparison-card">
      <header><h3>{config.title}</h3><p>{config.text}</p></header>
      <div className="chart-plot"><ResponsiveContainer width="100%" height={210}>
        <LineChart data={keys} margin={{ top: 12, right: 16, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="t" type="number" domain={[0, 'dataMax']} {...axis} />
          <YAxis {...axis} allowDecimals={config.field === 2} reversed={trace.algorithm === 'PRIORITY' || config.reversed} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={t => `t = ${t}`} formatter={v => Number(v).toFixed(2)} />
          {trace.pids.map(pid => <Line key={pid} dataKey={`P${pid}`} type={config.curve} stroke={colorFor(state.processes, pid)}
            strokeWidth={2.5} dot={false} connectNulls={false} isAnimationActive={false} />)}
          <ReferenceLine x={now} stroke="var(--text)" strokeDasharray="3 3" />
        </LineChart>
      </ResponsiveContainer></div>
      <div className="legend">{trace.pids.map(pid => <span key={pid}><i style={{ background: colorFor(state.processes, pid) }} />P{pid}</span>)}</div>
    </article>
  </div>;
}
