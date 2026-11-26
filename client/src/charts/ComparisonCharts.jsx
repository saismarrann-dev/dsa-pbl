import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { completionCurve, policyColors } from './comparisonData.js';

const cpuColors = { busy: '#498c77', idle: '#9b9994' };
export const formatMetric = value => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });

const axis = { stroke: '#554f47', tickLine: false, axisLine: false, fontSize: 11 };
const grid = <CartesianGrid stroke="#dedbd2" strokeDasharray="2 4" vertical={false} />;
const margin = { top: 18, bottom: 2, left: 0, right: 17 };
const tooltipStyle = { background: '#fffdf7', border: '1px solid #cec8bc', borderRadius: 4 };
const cursor = { fill: '#efeae0' };

function Prism({ x, y, width, height, fill }) {
  if (!height || !width) return null;
  const right = x + width;
  const bottom = y + height;
  const depth = Math.min(5, width / 3);
  return <g className="chart-prism" fill={fill}>
    <path d={`M${right} ${y} l${depth} -${depth} v${height} l-${depth} ${depth} Z`}
      style={{ filter: 'brightness(.72)' }} />
    <rect x={x} y={y} width={width} height={height} />
    <path d={`M${x} ${y} l${depth} -${depth} H${right + depth} L${right} ${y} Z`}
      style={{ filter: 'brightness(1.25)' }} />
  </g>;
}

function StepRibbon({ points = [], stroke }) {
  if (points.length < 2) return null;
  const steps = [points[0]];
  for (const point of points.slice(1)) {
    steps.push({ x: point.x, y: steps.at(-1).y }, point);
  }
  const edge = steps.map(({ x, y }) => `${x} ${y}`);
  return <g className="chart-ribbon">
    {steps.slice(1).map(({ x, y }, index) => {
      const first = steps[index];
      return <path key={index} d={`M${first.x} ${first.y} L${x} ${y} l4 -4 L${first.x + 4} ${first.y - 4} Z`}
        fill={stroke} opacity={.32} />;
    })}
    <path d={`M${edge.join(' L')}`} stroke={stroke} strokeWidth={2} fill="none" />
  </g>;
}

function UnitTooltip({ unit, showName }) {
  return <Tooltip cursor={cursor} contentStyle={tooltipStyle} labelStyle={{ color: '#26241f' }}
    labelFormatter={(label, entries) => showName && entries?.length ? `${label} · ${entries[0].payload.name}` : label}
    formatter={(value, label) => [`${formatMetric(value)} ${unit}`, label]} />;
}

export function ChartCard({ title, description, children }) {
  return <article className="panel comparison-card">
    <header><h3>{title}</h3><p>{description}</p></header>
    {children}
  </article>;
}

export function SummaryChart({ metric, data, policyLabel }) {
  const chartData = data.map(({ algorithm, metrics }) => ({ policy: policyLabel(algorithm), algorithm, value: metrics[metric.key] }));
  return <ChartCard title={metric.title} description={metric.description}>
    <div className="chart-plot">
      <ResponsiveContainer width="100%" height={182} minWidth={0}>
        <BarChart data={chartData} margin={margin} accessibilityLayer>
          {grid}<XAxis dataKey="policy" {...axis} /><YAxis {...axis} width={40} domain={[0, metric.max ?? 'auto']} />
          {UnitTooltip({ unit: metric.unit })}
          <Bar dataKey="value" name={metric.title} maxBarSize={42} shape={Prism} isAnimationActive={false}>
            {chartData.map(({ algorithm }) => <Cell key={algorithm} fill={policyColors[algorithm]} />)}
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
              fill={policyColors[policy]} maxBarSize={23} shape={Prism} isAnimationActive={false} />)}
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
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#26241f' }} labelFormatter={time => `t = ${time}`} />
          {runs.map(({ algorithm }) => <Line key={algorithm} dataKey={algorithm} name={policyLabel(algorithm)} type="stepAfter"
            stroke={policyColors[algorithm]} shape={StepRibbon} dot={false} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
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
          <Bar dataKey="busy" name="Busy" stackId="cpu" shape={Prism} fill={cpuColors.busy} maxBarSize={49} isAnimationActive={false} />
          <Bar dataKey="idle" name="Idle" stackId="cpu" shape={Prism} fill={cpuColors.idle} maxBarSize={49} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <div className="chart-legend">{Object.entries(cpuColors).map(([key, color]) =>
        <span key={key}><i style={{ color }} />{key === 'busy' ? 'Busy' : 'Idle'}</span>)}</div>
    </div>
  </ChartCard>;
}
