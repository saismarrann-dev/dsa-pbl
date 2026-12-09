import { useState } from 'react';
import Icon from './Icon.jsx';
import { request } from '../services/api.js';
import { colorFor, rankLabel, ruleFor } from '../lib/trace.js';

/* Exercise mode: the student guesses the next dispatch; the C engine runs a copy forward
   to the actual next dispatch and grades the guess. */
export default function PredictQuiz({ state, busy, mutate }) {
  const [result, setResult] = useState(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [error, setError] = useState('');
  const fresh = result && result.now === state.simulationTime && result.key === state.algorithm;
  const candidates = state.processes.filter(p => p.state !== 'COMPLETED');
  const names = new Map(state.processes.map(p => [p.pid, p.name]));
  const rule = ruleFor(state.algorithm);

  async function guess(pid) {
    setError('');
    try {
      const answer = await request('/simulation/predict', 'POST', { pid });
      setResult({ ...answer, key: state.algorithm });
      if (answer.answer) setScore(s => ({ right: s.right + (answer.correct ? 1 : 0), total: s.total + 1 }));
    } catch (problem) { setError(problem.message); }
  }

  return <section className="panel quiz">
    <div className="panel-heading toolbar">
      <div><h2>Predict the next dispatch. <span>The engine checks.</span></h2>
        <p>Which process will the {state.algorithm} scheduler put on the CPU next? Think about the ready set, the running process’s slice, and upcoming arrivals. Pick one; the C engine runs a copy forward and grades it.</p></div>
      <p className="quiz-score" aria-live="polite"><b>{score.right}</b><span>/ {score.total}</span><small>correct</small></p>
    </div>
    {state.status === 'DONE' || !candidates.length ? <p className="empty">The run is complete. Reset to practise again.</p> : <>
      <div className="quiz-options" role="group" aria-label="Your prediction">
        {candidates.map(p => <button type="button" key={p.pid} className={`button ${fresh && result.guess === p.pid ? (result.correct ? 'right' : 'wrong') : ''}`}
          disabled={busy || fresh} onClick={() => guess(p.pid)}><i className="quiz-dot" aria-hidden="true" style={{ background: colorFor(state.processes, p.pid) }} /><code>P{p.pid}</code> {p.name}</button>)}
      </div>
      {error && <p role="alert" className="error banner">{error}</p>}
      {fresh && <div className={`quiz-result ${result.correct ? 'right' : 'wrong'}`} aria-live="polite">
        <strong>{!result.answer ? 'No further dispatch will happen.' : result.correct ? `Correct: P${result.answer} is dispatched at t=${result.at}.` : `Not quite: the engine dispatches P${result.answer} at t=${result.at}.`}</strong>
        <p>{result.running && result.at > result.now
          ? `P${result.running} keeps the CPU until t=${result.at}. The ready set can change before then (arrivals, wake-ups, aging), so the decision is made at that moment.`
          : `Decision rule: ${rule.short}; ties go to the ${rule.tie}.`}</p>
        {result.ranking.length > 0 && <ol className="event-ranking">{result.ranking.map((row, i) =>
          <li key={row.pid} className={row.pid === result.answer ? 'chosen' : ''}><code>P{row.pid}</code> {names.get(row.pid)} <small>{rankLabel(state.algorithm, row, i)}</small></li>)}</ol>}
        <button type="button" className="button primary" disabled={busy || !['INITIAL', 'PAUSED'].includes(state.status)}
          onClick={() => mutate('/simulation/step')}><Icon name="step" /> Step forward to see it happen</button>
      </div>}
    </>}
  </section>;
}
