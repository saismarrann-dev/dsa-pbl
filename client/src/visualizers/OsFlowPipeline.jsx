import { useMemo } from 'react';
import { Background, Controls, MarkerType, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

export default function OsFlowPipeline({ state, running, candidate, nextEvent }) {
  const blocked = state.processes.filter(p => p.state === 'BLOCKED');

  const nodes = useMemo(() => [
    {
      id: 'future',
      position: { x: 20, y: 95 },
      data: {
        label: (
          <div className="rf-node">
            <small>Event heap</small>
            <strong>{state.structures.future.length} pending</strong>
            <span>{nextEvent ? `Next: P${nextEvent.pid} @ t=${nextEvent.key}` : 'No arrivals'}</span>
          </div>
        )
      }
    },
    {
      id: 'ready',
      position: { x: 245, y: 95 },
      data: {
        label: (
          <div className="rf-node">
            <small>Ready set: {state.algorithm}</small>
            <strong>{state.ready} waiting</strong>
            <span>{candidate ? `Next: P${candidate.pid}` : 'Empty'}</span>
          </div>
        )
      }
    },
    {
      id: 'cpu',
      position: { x: 475, y: 85 },
      data: {
        label: (
          <div className={`rf-node rf-cpu ${running ? 'active' : ''}`}>
            <small>CPU core 0</small>
            <strong>{running ? `P${running.pid}: ${running.name}` : 'Idle'}</strong>
            <span>{running ? `${running.executed}/${running.burst} units` : `t = ${state.simulationTime}`}</span>
          </div>
        )
      }
    },
    {
      id: 'io',
      position: { x: 475, y: 225 },
      data: {
        label: (
          <div className="rf-node">
            <small>I/O wait device</small>
            <strong>{blocked.length} blocked</strong>
            <span>{blocked.length ? blocked.map(p => `P${p.pid}`).join(', ') : 'Idle'}</span>
          </div>
        )
      }
    },
    {
      id: 'done',
      position: { x: 720, y: 95 },
      data: {
        label: (
          <div className="rf-node rf-done">
            <small>Completed</small>
            <strong>{state.completed} / {state.total}</strong>
            <span>{state.metrics.utilization.toFixed(1)}% CPU util</span>
          </div>
        )
      }
    }
  ], [state, running, candidate, nextEvent, blocked]);

  const edges = useMemo(() => {
    const activeStroke = 'var(--color-accent)';
    const idleStroke = 'var(--color-ink-rule)';
    const ioStroke = 'var(--color-error)';
    return [
      {
        id: 'e-future-ready',
        source: 'future',
        target: 'ready',
        label: 'admit',
          animated: false,
        style: { stroke: state.structures.future.length ? activeStroke : idleStroke, strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: state.structures.future.length ? activeStroke : idleStroke }
      },
      {
        id: 'e-ready-cpu',
        source: 'ready',
        target: 'cpu',
        label: 'dispatch',
          animated: false,
        style: { stroke: running || state.ready ? activeStroke : idleStroke, strokeWidth: 2.2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: running || state.ready ? activeStroke : idleStroke }
      },
      {
        id: 'e-cpu-io',
        source: 'cpu',
        target: 'io',
        label: 'I/O block',
          animated: false,
        style: { stroke: blocked.length ? ioStroke : idleStroke, strokeWidth: 1.8 },
        markerEnd: { type: MarkerType.ArrowClosed, color: blocked.length ? ioStroke : idleStroke }
      },
      {
        id: 'e-io-ready',
        source: 'io',
        target: 'ready',
        label: 'wake-up',
          animated: false,
        style: { stroke: blocked.length ? activeStroke : idleStroke, strokeWidth: 1.8 },
        markerEnd: { type: MarkerType.ArrowClosed, color: blocked.length ? activeStroke : idleStroke }
      },
      {
        id: 'e-cpu-done',
        source: 'cpu',
        target: 'done',
        label: 'retire',
          animated: false,
        style: { stroke: state.completed ? activeStroke : idleStroke, strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: state.completed ? activeStroke : idleStroke }
      }
    ];
  }, [state.structures.future.length, state.ready, state.completed, running, blocked.length]);

  return (
    <div className="rf-stage" aria-label="Interactive OS pipeline flow graph">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        proOptions={{ hideAttribution: true }}
        nodesConnectable={false}
      >
        <Background gap={18} size={1} color="var(--color-rule)" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
