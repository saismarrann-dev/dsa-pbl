import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { motion } from 'motion/react';

const colors = ['#9382fc', '#60c7e4', '#67d6a4', '#fdaf7a', '#e98ccb', '#7799fa', '#d4c767', '#bba0e8'];

export default function Gantt({ timeline, processes, time }) {
  const [zoom, setZoom] = useState(1);
  const [chosen, setChosen] = useState(null);
  const [hover, setHover] = useState(null);
  const [scrubTime, setScrubTime] = useState(null);
  const playheadRef = useRef(null);
  const scrubbedIdx = scrubTime === null ? -1 : timeline.findIndex(seg => scrubTime >= seg.start && scrubTime <= seg.end);
  const segment = timeline[hover ?? chosen ?? (scrubbedIdx >= 0 ? scrubbedIdx : -1)] ?? null;

  useEffect(() => {
    if (!playheadRef.current || scrubTime === null || !time) return;
    gsap.to(playheadRef.current, { left: `${(scrubTime / time) * 100}%`, duration: 0.14, ease: 'power2.out' });
  }, [scrubTime, time]);
  const names = new Map(processes.map((p, i) => [p.pid, { name: p.name, color: colors[i % colors.length] }]));
  const switchAt = index => index > 0 && timeline[index - 1].pid !== null &&
    timeline[index].pid !== null && timeline[index - 1].pid !== timeline[index].pid;
  const grid = Math.max(1, Math.ceil(time / 12));
  const ticks = time ? [...Array(Math.floor(time / grid) + 1)].map((_, i) => i * grid) : [0];
  if (ticks.at(-1) !== time) {
    if (ticks.length > 1 && time - ticks.at(-1) < grid * 0.5) ticks.pop();
    ticks.push(time);
  }

  return <>
    <div className="panel-heading toolbar"><div><h2>CPU execution</h2><p>Hover, focus, select a block, or scrub the playhead across time.</p></div>
      <div className="actions">
        {time > 0 && <label className="zoom">Scrub t={scrubTime ?? time} <input aria-label="Scrub timeline playhead" type="range" min="0" max={time} step="0.5"
          value={scrubTime ?? time} onChange={event => setScrubTime(Number(event.target.value))} /></label>}
        <label className="zoom">Zoom <input aria-label="Timeline zoom" type="range" min="1" max="8" value={zoom} onChange={event => setZoom(Number(event.target.value))} /></label>
      </div>
    </div>
    {!timeline.length ? <p className="empty tall-empty">Start the simulation or execute a step to record CPU activity.</p> :
      <div className="gantt-scroll">
        <div className="gantt-area" style={{ minWidth: `${100 * zoom}%` }}>
          <div className="gantt-ruler">{ticks.map(tick => <span key={tick} style={{ left: `${tick / time * 100}%` }}>{tick}</span>)}</div>
          <div className="gantt-track" style={{ position: 'relative' }}>
            {scrubTime !== null && time > 0 && <div ref={playheadRef} className="gantt-playhead" aria-hidden="true" />}
            {timeline.map((item, index) => {
            const desc = `${item.pid === null ? 'Idle' : item.overhead ? `Context switch to P${item.pid}` : `P${item.pid}`}, start ${item.start}, end ${item.end}, duration ${item.end - item.start}`;
            return <motion.button type="button" key={index} title={desc} aria-label={desc} aria-pressed={chosen === index}
              initial={{ opacity: 0, scaleX: 0.5 }} animate={{ opacity: 1, scaleX: 1 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className={`gantt-block ${item.pid === null ? 'idle' : ''} ${item.overhead ? 'overhead' : ''} ${switchAt(index) ? 'switched' : ''}`}
              style={{ width: `${(item.end - item.start) / time * 100}%`, transformOrigin: 'left center', '--block-color': names.get(item.pid)?.color }}
              onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(index)} onBlur={() => setHover(null)} onClick={() => setChosen(index)}>
              {item.pid === null ? 'Idle' : item.overhead ? 'CS' : `P${item.pid}`}
            </motion.button>;
          })}</div>
        </div>
      </div>}
    <div className="legend timeline-key">
      {processes.map(p => <span key={p.pid}><i style={{ background: names.get(p.pid).color }} />P{p.pid}</span>)}
      <span><i className="idle-key" /> Idle</span><span><i className="overhead-key" /> Switch overhead (CS)</span><span><i className="switch-key" /> Context switch</span>
    </div>
    {segment && <dl className="segment-details">
      <div><dt>Process</dt><dd>{segment.overhead ? `Switching to P${segment.pid}` : segment.pid ? `P${segment.pid} · ${names.get(segment.pid)?.name ?? 'Process'}` : 'Idle CPU'}</dd></div>
      <div><dt>Start</dt><dd>{segment.start}</dd></div>
      <div><dt>End</dt><dd>{segment.end}</dd></div>
      <div><dt>Duration</dt><dd>{segment.end - segment.start}</dd></div>
      <div><dt>Context switch</dt><dd>{switchAt(hover ?? chosen) ? 'Yes' : 'No'}</dd></div>
    </dl>}
  </>;
}
