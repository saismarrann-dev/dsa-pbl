import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { completionCurve, policyColors } from './comparisonData.js';

const cpuColors = { busy: '#111111', idle: '#d6d6d1' };
export const formatMetric = value => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });

const font = '"Inter Tight Variable", "Inter Tight", "Helvetica Neue", Arial, sans-serif';
const axis = { stroke: '#9b9b98', tickLine: false, axisLine: false, tick: { fill: '#8a8a85', fontSize: 11, fontFamily: font } };
const grid = <CartesianGrid stroke="#ecece8" vertical={false} />;
const margin = { top: 14, bottom: 2, left: 0, right: 12 };
const tooltipStyle = {
  background: '#ffffff', border: 0, borderRadius: 14, padding: '8px 12px', fontFamily: font, fontSize: 12,
  boxShadow: '0 18px 36px -18px rgb(0 0 0 / 0.45), 0 0 0 1px rgb(0 0 0 / 0.05)'
};
const cursor = { fill: '#f1f1ee', radius: 8 };
const barRadius = [7, 7, 2, 2];

/* Cumulative completions as a thick step line with a soft band beneath each riser. */
function StepRibbon({ points = [], stroke }) {
  if (points.length < 2) return null;
  const steps = [points[0]];
  for (const point of points.slice(1)) {
    steps.push({ x: point.x, y: steps.at(-1).y }, point);
  }
  const edge = steps.map(({ x, y }) => `${x} ${y}`);
  return <g className="chart-ribbon">
    <path d={`M${edge.join(' L')}`} stroke={stroke} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
  </g>;
}

/* The policy that does best on a metric, or null when they tie or the metric has no direction. */
function bestEntry(data, metric) {
  if (!metric.better || data.length < 2) return null;
  const sorted = [...data].sort((a, b) => metric.better === 'high' ? b.value - a.value : a.value - b.value);
  return sorted[0].value === sorted.at(-1).value ? null : sorted[0];
}

function UnitTooltip({ unit, showName }) {
  return <Tooltip cursor={cursor} contentStyle={tooltipStyle} labelStyle={{ color: '#111111', fontWeight: 600 }}
    labelFormatter={(label, entries) => showName && entries?.length ? `${label} · ${entries[0].payload.name}` : label}
    formatter={(value, label) => [`${formatMetric(value)} ${unit}`, label]} />;
}

export function ChartCard({ title, description, aside, children }) {
  return <article className="panel comparison-card">
    <header><div><h3>{title}</h3><p>{description}</p></div>{aside}</header>
    {children}
  </article>;
}

export function SummaryChart({ metric, data, policyLabel }) {
  const chartData = data.map(({ algorithm, metrics }) => ({ policy: policyLabel(algorithm), algorithm, value: metrics[metric.key] }));
  const best = bestEntry(chartData, metric);
  const aside = metric.better && <p className={`chart-best${best ? '' : ' is-tie'}`}>
    {best ? <><span>Best</span><b>{best.policy}</b>{formatMetric(best.value)}{metric.unit === '%' ? '%' : ''}</> : <span>All tie</span>}
  </p>;
  return <ChartCard title={metric.title} description={metric.description} aside={aside}>
    <div className="chart-plot">
      <ResponsiveContainer width="100%" height={182} minWidth={0}>
        <BarChart data={chartData} margin={margin} accessibilityLayer>
          {grid}<XAxis dataKey="policy" {...axis} /><YAxis {...axis} width={40} domain={[0, metric.max ?? 'auto']} />
          {UnitTooltip({ unit: metric.unit })}
          <Bar dataKey="value" name={metric.title} maxBarSize={34} radius={barRadius} isAnimationActive={false}>
            {chartData.map(({ algorithm }) => <Cell key={algorithm} fill={policyColors[algorithm]}
              fillOpacity={best && best.algorithm !== algorithm ? 0.55 : 1} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  </ChartCard>;
}

export function ProcessChart({ metric, data, focused, max, policies, policyLabel }) {
  if (focused && data.length === 1) {
    const [job] = data;
    const comparison = policies.map(algorithm => ({ algorithm, metrics: job[algorithm] }));
    return <SummaryChart metric={{ ...metric, title: metric.title.replace(' by process', ''), max,
      description: `${job.pid} · ${job.name}` }} data={comparison} policyLabel={policyLabel} />;
  }
  const chartData = data.map(row => ({
    pid: row.pid, name: row.name,
    ...Object.fromEntries(policies.map(policy => [policy, row[policy]?.[metric.key]]))
  }));
  return <ChartCard title={metric.title} description={metric.description}>
    <div className="chart-plot chart-scroll">
      <div style={{ minWidth: Math.max(218, chartData.length * (policies.length * 12 + 20)) }}>
        <ResponsiveContainer width="100%" height={192} minWidth={0}>
          <BarChart data={chartData} margin={margin} barGap={2} accessibilityLayer>
            {grid}<XAxis dataKey="pid" {...axis} interval={0} /><YAxis {...axis} width={39} domain={[0, max]} />
            {UnitTooltip({ unit: metric.unit, showName: true })}
            {policies.map(policy => <Bar key={policy} dataKey={policy} name={policyLabel(policy)}
              fill={policyColors[policy]} maxBarSize={18} radius={[5, 5, 1, 1]} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  </ChartCard>;
}

export function CompletionChart({ runs, policyLabel }) {
  return <ChartCard title="Completions over time" description="Cumulative jobs finished at each timestamp.">
    <div className="chart-plot">
      <ResponsiveContainer width="100%" height={214} minWidth={0}>
        <LineChart data={completionCurve(runs)} margin={margin} accessibilityLayer>
          {grid}<XAxis dataKey="time" type="number" domain={[0, 'dataMax']} allowDecimals={false} {...axis} />
          <YAxis allowDecimals={false} width={34} {...axis} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#111111', fontWeight: 600 }} cursor={{ stroke: '#d6d6d1' }} labelFormatter={time => `t = ${time}`} />
          {runs.map(({ algorithm }) => <Line key={algorithm} dataKey={algorithm} name={policyLabel(algorithm)} type="stepAfter"
            stroke={policyColors[algorithm]} shape={StepRibbon} dot={false} strokeWidth={2.5} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
      <div className="chart-legend">{runs.map(({ algorithm }) =>
        <span key={algorithm}><i style={{ color: policyColors[algorithm] }} />{policyLabel(algorithm)}</span>)}</div>
    </div>
  </ChartCard>;
}

export function CpuTimeChart({ runs, policyLabel }) {
  const data = runs.map(({ algorithm, busy, idle }) => ({ algorithm: policyLabel(algorithm), busy, idle }));
  return <ChartCard title="CPU busy vs idle" description="Actual time spent running work versus waiting for the next event.">
    <div className="chart-plot">
      <ResponsiveContainer width="100%" height={214} minWidth={0}>
        <BarChart data={data} margin={margin} accessibilityLayer>
          {grid}<XAxis dataKey="algorithm" {...axis} /><YAxis width={36} {...axis} />
          {UnitTooltip({ unit: 'CPU units' })}
          <Bar dataKey="busy" name="Busy" stackId="cpu" fill={cpuColors.busy} maxBarSize={28} radius={[2, 2, 7, 7]} isAnimationActive={false} />
          <Bar dataKey="idle" name="Idle" stackId="cpu" fill={cpuColors.idle} maxBarSize={28} radius={barRadius} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <div className="chart-legend">{Object.entries(cpuColors).map(([key, color]) =>
        <span key={key}><i style={{ color }} />{key === 'busy' ? 'Busy' : 'Idle'}</span>)}</div>
    </div>
  </ChartCard>;
}
