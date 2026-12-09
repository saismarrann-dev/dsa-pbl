const fmt = value => Number(value.toFixed(3)).toString();
/* The working, then the answer set large. */
const Eq = ({ work, result, unit }) => <><span className="dv-work">{work} =</span> <b className="dv-result">{result}</b>{unit && <span className="dv-unit"> {unit}</span>}</>;
const None = ({ children }) => <span className="dv-none">{children}</span>;

/* "Show your work": each metric derived from raw timestamps, the way an exam answer would. */
export default function MetricDerivation({ state }) {
  const done = state.processes.filter(p => p.completion !== null);
  const sum = key => done.reduce((total, p) => total + p[key], 0);
  const busy = state.processes.reduce((total, p) => total + p.executed, 0);
  const time = state.simulationTime;
  /* xᵢ shares come from the engine (sim_share), the same values its fairness metric uses. */
  const eligible = state.processes.filter(p => p.share !== null);
  const shares = eligible.map(p => p.share);
  const shareSum = shares.reduce((a, b) => a + b, 0);
  const shareSquares = shares.reduce((a, b) => a + b * b, 0);

  return <section className="panel derivation">
    <div className="panel-heading"><h2>Show your work, <span>from raw timestamps.</span></h2>
      <p>Metrics derived step by step from each process’s timestamps. A = arrival, F = first dispatch, C = completion, B = CPU burst, IO = I/O time.</p></div>
    <div className="table-scroll"><table>
      <thead><tr><th scope="col">Process</th><th scope="col">A</th><th scope="col">F</th><th scope="col">C</th><th scope="col">B + IO</th>
        <th scope="col">Turnaround = C − A</th><th scope="col">Waiting = TAT − B − IO</th><th scope="col">Response = F − A</th></tr></thead>
      <tbody>{state.processes.map(p => {
        const first = p.firstRun;
        return <tr key={p.pid}>
          <td><span className="process-cell"><code>P{p.pid}</code>{p.name}</span></td>
          <td className="numeric">{p.arrival}</td><td className="numeric">{first ?? '—'}</td><td className="numeric">{p.completion ?? '—'}</td>
          <td className="numeric">{p.burst}{p.ioTime ? ` + ${p.ioTime}` : ''}</td>
          <td className="numeric">{p.completion === null ? '—' : `${p.completion} − ${p.arrival} = ${p.turnaround}`}</td>
          <td className="numeric">{p.completion === null ? '—' : `${p.turnaround} − ${p.burst}${p.ioTime ? ` − ${p.ioTime}` : ''} = ${p.waiting}`}</td>
          <td className="numeric">{first === null ? '—' : `${first} − ${p.arrival} = ${p.response}`}</td>
        </tr>;
      })}</tbody>
    </table></div>
    <dl className="derivation-totals">
      <div><dt>Average waiting</dt><dd>{done.length ? <Eq work={`(${done.map(p => p.waiting).join(' + ')}) ÷ ${done.length}`} result={fmt(sum('waiting') / done.length)} /> : <None>Needs a completed process</None>}</dd></div>
      <div><dt>Average turnaround</dt><dd>{done.length ? <Eq work={`(${done.map(p => p.turnaround).join(' + ')}) ÷ ${done.length}`} result={fmt(sum('turnaround') / done.length)} /> : <None>Needs a completed process</None>}</dd></div>
      <div><dt>CPU utilization</dt><dd>{time ? <Eq work={`busy ${busy} ÷ elapsed ${time}`} result={`${fmt(100 * busy / time)}%`} /> : <None>Clock has not started</None>}
        {state.metrics.overhead > 0 && <small>{state.metrics.overhead} units went to context-switch overhead ({state.metrics.switches} switches × {state.switchCost}); they count as elapsed but not busy.</small>}</dd></div>
      <div><dt>Throughput</dt><dd>{time ? <Eq work={`${done.length} completed ÷ ${time}`} result={fmt(done.length / time)} unit="jobs per unit" /> : <None>Clock has not started</None>}</dd></div>
      <div><dt>Jain fairness</dt><dd>{shareSquares ? <Eq work={`(Σxᵢ)² ÷ (n·Σxᵢ²) = ${fmt(shareSum ** 2)} ÷ (${eligible.length} × ${fmt(shareSquares)})`} result={fmt(shareSum ** 2 / (eligible.length * shareSquares))} /> : <None>Needs CPU service</None>}
        <small>xᵢ = CPU received ÷ time in system. 1 means perfectly equal service.</small></dd></div>
    </dl>
  </section>;
}
