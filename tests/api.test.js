import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import { createApplication } from '../server/index.js';

async function api(t, options) {
  const instance = await createApplication(options);
  t.after(() => instance.close());
  return async (path, method = 'GET', body, expected = 200) => {
    const raw = [];
    const socket = new Duplex({ read() {}, write(chunk, _encoding, callback) {
      raw.push(Buffer.from(chunk));
      callback();
    } });
    const request = new IncomingMessage(socket);
    request.url = '/api' + path;
    request.method = method;
    request.httpVersionMajor = 1;
    request.httpVersionMinor = 1;
    request.headers = { host: 'localhost' };
    if (body !== undefined) {
      const data = Buffer.from(JSON.stringify(body));
      Object.assign(request.headers, { 'content-type': 'application/json', 'content-length': String(data.length) });
      request.push(data);
    }
    request.complete = true;
    request.push(null);

    const response = new ServerResponse(request);
    response.assignSocket(socket);
    await new Promise((resolve, reject) => {
      response.once('finish', resolve);
      response.once('error', reject);
      instance.app(request, response);
    });
    const wire = Buffer.concat(raw).toString();
    const data = JSON.parse(wire.slice(wire.indexOf('\r\n\r\n') + 4));
    socket.destroy();
    assert.equal(response.statusCode, expected, JSON.stringify(data));
    return data;
  };
}

test('API validation, stateful engine, comparison isolation, and tree frames', async t => {
  const request = await api(t, { seed: false, tickMs: 0 });
  const task = { pid: 101, name: 'Render "α" 雪', arrival: 0, burst: 4 };
  await request('/processes', 'POST', { ...task, burst: -1 }, 400);
  const state = await request('/processes', 'POST', task, 201);
  assert.equal(state.processes[0].name, task.name);
  assert.deepEqual(state.frames.map(frame => frame.event), ['BEFORE', 'INSERTION', 'ROOT_RECOLORING', 'AFTER']);
  await request('/processes', 'POST', task, 409);
  await request('/processes', 'POST', { ...task, pid: 105, arrival: 7 }, 201);
  await request('/processes/999', 'DELETE', undefined, 404);
  assert.equal((await request('/simulation/tree')).tree.root, 101);
  assert.equal((await request('/simulation/statistics')).metrics.utilization, 0);
  const comparison = await request('/simulation/comparison');
  assert.deepEqual(comparison.comparison.map(row => row.algorithm), ['FCFS', 'SJF', 'RR', 'CFS', 'PRIORITY', 'MLFQ']);
  assert.ok(comparison.comparison.every(row => row.time === 11 && row.metrics.completed === 2));
  for (const run of comparison.comparison) {
    assert.equal(run.busy, 8);
    assert.equal(run.idle, 3);
    assert.equal(run.processes[1].completion, 11);
    assert.equal(run.processes[1].dispatches, ['RR', 'CFS', 'MLFQ'].includes(run.algorithm) ? 2 : 1);
  }
  assert.equal((await request('/simulation/state')).simulationTime, 0);
  const first = await request('/simulation/step', 'POST');
  assert.equal(first.runningProcess, 101);
  assert.equal(first.simulationTime, 1);
  assert.equal(first.status, 'PAUSED');
  await request('/processes/105', 'DELETE', undefined, 409);
  await request('/simulation/reset', 'POST');
  await request('/processes/105', 'DELETE');
  assert.equal((await request('/processes')).processes.length, 1);
});

test('lab operations use separate engine structures', async t => {
  const request = await api(t, { seed: true, tickMs: 0 });
  for (const pid of [5, 6, 7]) await request('/lab', 'POST', { kind: 'tree', action: 'insert', pid, key: 12 });
  const state = await request('/lab');
  assert.equal(state.tree.root, 6);
  assert.ok(state.frames.some(frame => frame.event === 'LEFT_ROTATION'));
  const deleted = await request('/lab', 'POST', { kind: 'tree', action: 'delete', pid: 6, key: 12 });
  assert.ok(deleted.treeValid);
  for (const pid of [1, 18]) await request('/lab', 'POST', { kind: 'hash', action: 'insert', pid });
  assert.deepEqual((await request('/lab')).structures.hash[1], [18, 1]);
  assert.equal((await request('/simulation/state')).total, 5);
});

test('background execution starts, pauses, resumes, and completes', async t => {
  const request = await api(t, { seed: false, tickMs: 8 });
  await request('/processes', 'POST', { pid: 1, name: 'Work', burst: 15 }, 201);
  await request('/simulation/start', 'POST');
  const paused = await request('/simulation/pause', 'POST');
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal((await request('/simulation/state')).simulationTime, paused.simulationTime);
  await request('/simulation/resume', 'POST');
  let final;
  for (let i = 0; i < 100; i++) {
    final = await request('/simulation/state');
    if (final.status === 'DONE') break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(final.status, 'DONE');
  assert.equal(final.simulationTime, 15);
});

test('editing updates ready structures, supports PID changes, and requires an explicit rewind', async t => {
  const request = await api(t, { seed: true, tickMs: 0 });
  const initial = await request('/simulation/state');
  const [first, second] = initial.processes;
  const update = { ...first, pid: 222, name: 'Edited task', arrival: 0, burst: 12, priority: -15, weight: 1500, blockAt: 2, ioTime: 3 };
  await request(`/processes/${first.pid}`, 'PUT', { ...update, pid: second.pid }, 409);
  await request('/processes/404', 'PUT', update, 404);
  const edited = await request(`/processes/${first.pid}`, 'PUT', update);
  assert.equal(edited.processes[0].pid, 222);
  assert.equal(edited.processes[0].ioTime, 3);
  assert.equal(edited.processes[0].remaining, 12);
  assert.equal(edited.structures.hash.flat().includes(first.pid), false);
  assert.equal(edited.structures.hash.flat().includes(222), true);
  await request('/simulation/algorithm', 'POST', { algorithm: 'PRIORITY' });
  assert.equal((await request('/simulation/state')).priorityQueue[0].pid, 222);
  const running = await request('/simulation/step', 'POST');
  assert.equal(running.runningProcess, 222);
  await request('/processes/222', 'PUT', { ...update, arrival: 9 }, 409);
  assert.equal((await request('/simulation/state')).simulationTime, 1);
  const rewound = await request('/processes/222', 'PUT', { ...update, arrival: 9, rewind: true });
  assert.equal(rewound.simulationTime, 0);
  assert.equal(rewound.processes[0].state, 'NEW');
  assert.equal(rewound.structures.future.some(event => event.pid === 222 && event.key === 9), true);
});

test('each workload preset produces complete per-policy results with a consistent process set', async t => {
  const request = await api(t, { seed: false, tickMs: 0 });
  for (const preset of ['mixed', 'convoy', 'interactive', 'aging']) {
    const state = await request('/simulation/workload', 'POST', { preset });
    const { comparison } = await request('/simulation/comparison');
    assert.equal(comparison.length, 6);
    for (const run of comparison) {
      assert.deepEqual(run.processes.map(p => p.pid), state.processes.map(p => p.pid));
      assert.equal(run.busy + run.idle, run.time);
      assert.ok(run.processes.every(p => p.waiting >= 0 && p.turnaround >= p.burst && p.dispatches >= 1));
    }
  }
});

test('step back restores exact engine state across idle, execution, and completion', async t => {
  const request = await api(t, { seed: false, tickMs: 0 });
  const base = await request('/processes', 'POST', { pid: 1, name: 'Delayed task', arrival: 4, burst: 2 }, 201);
  await request('/simulation/back', 'POST', undefined, 409);
  const arrived = await request('/simulation/step', 'POST');
  assert.equal(arrived.simulationTime, 4);
  assert.deepEqual(arrived.timeline, [{ pid: null, start: 0, end: 4 }]);
  const running = await request('/simulation/step', 'POST');
  assert.equal(running.runningProcess, 1);
  assert.equal((await request('/simulation/step', 'POST')).status, 'DONE');
  assert.deepEqual(await request('/simulation/back', 'POST'), running);
  assert.deepEqual(await request('/simulation/back', 'POST'), arrived);
  assert.deepEqual(await request('/simulation/back', 'POST'), base);
  assert.deepEqual(await request('/simulation/step', 'POST'), arrived);
  assert.equal((await request('/simulation/reset', 'POST')).canStepBack, false);
});

test('lab examples use the corresponding real scheduler without changing the live run', async t => {
  const request = await api(t, { seed: true, tickMs: 0 });
  const original = await request('/simulation/step', 'POST');
  const tree = await request('/lab/example/CFS');
  const heap = await request('/lab/example/SJF');
  const queue = await request('/lab/example/FCFS');
  const ring = await request('/lab/example/RR');
  assert.equal(tree.tree.nodes.length, 4);
  assert.equal(heap.structures.heap.length, 4);
  assert.equal(queue.structures.queue.length, 4);
  assert.equal(ring.structures.circular.items.length, 4);
  assert.equal(tree.structures.future.length, 1);
  assert.deepEqual(await request('/simulation/state'), original);
});

test('trace replays the live policy step by step and matches the live run', async t => {
  const request = await api(t, { seed: true, tickMs: 0 });
  const initial = await request('/simulation/state');
  assert.ok(initial.processes.every(p => p.executed === 0));
  const trace = await request('/simulation/trace');
  assert.equal(trace.algorithm, initial.algorithm);
  assert.deepEqual(trace.pids, initial.processes.map(p => p.pid));
  assert.equal(trace.truncated, false);
  assert.equal(trace.steps[0].t, 0);
  assert.equal(trace.steps[0].ran, null);
  assert.ok(trace.steps.every(step => step.p.length === trace.pids.length));
  assert.ok(trace.steps.at(-1).p.every(([state]) => state === 4));
  let live = initial;
  for (let i = 1; i <= 6; i++) {
    live = await request('/simulation/step', 'POST');
    const step = trace.steps[i];
    assert.equal(step.t, live.simulationTime);
    assert.equal(step.switches, live.metrics.switches);
    assert.deepEqual(step.p.map(row => row[1]), live.processes.map(p => p.remaining));
  }
  assert.ok(live.processes.some(p => p.executed > 0));
  const { comparison } = await request('/simulation/comparison');
  for (const run of comparison) {
    assert.equal(run.timeline.at(-1).end, run.time);
    assert.equal(run.timeline.filter(s => s.pid !== null).reduce((sum, s) => sum + s.end - s.start, 0), run.busy);
  }
});

test('engine-side lanes, events, and rankings agree with the engine metrics', async t => {
  const request = await api(t, { seed: false, tickMs: 0 });
  for (const preset of ['mixed', 'convoy', 'interactive', 'aging']) {
    await request('/simulation/workload', 'POST', { preset });
    for (const algorithm of ['FCFS', 'SJF', 'RR', 'CFS', 'PRIORITY', 'MLFQ']) for (const switchCost of [0, 2]) {
      await request('/simulation/algorithm', 'POST', { algorithm, quantum: 3, switchCost });
      const trace = await request('/simulation/trace');
      const run = (await request('/simulation/comparison')).comparison.find(r => r.algorithm === algorithm);
      for (const p of run.processes) {
        const lane = trace.lanes.find(l => l.pid === p.pid);
        const total = state => lane.spans.filter(s => s.state === state).reduce((a, s) => a + s.end - s.start, 0);
        assert.equal(total('RUNNING'), p.burst, `${algorithm} P${p.pid} running`);
        assert.equal(total('BLOCKED'), p.ioTime, `${algorithm} P${p.pid} blocked`);
        assert.equal(total('READY') + total('SWITCH'), p.waiting, `${algorithm} P${p.pid} waiting`);
      }
      for (const event of trace.events.filter(e => e.kind === 'DISPATCH')) assert.equal(event.ranked[0].pid, event.pid);
      for (const [i, step] of trace.steps.entries()) {
        const ranks = step.p.map(row => row[5]).filter(rank => rank >= 0).sort((a, b) => a - b);
        assert.deepEqual(ranks, [...ranks.keys()]);
        assert.equal(ranks.length, step.ready);
        const next = trace.steps[i + 1];
        if (next?.dispatch) assert.equal(trace.pids[step.p.findIndex(row => row[5] === 0)], next.dispatch);
      }
      assert.equal(trace.events.filter(e => e.kind === 'COMPLETE').length, run.processes.length);
      assert.equal(run.overhead, switchCost * run.metrics.switches);
    }
  }
});

test('prediction quiz and multicore simulation are computed by the engine', async t => {
  const request = await api(t, { seed: true, tickMs: 0 });
  const state = await request('/simulation/state');
  const truth = await request('/simulation/predict', 'POST', { pid: 0 });
  assert.equal(truth.answer, state.ranking[0].pid);
  assert.equal((await request('/simulation/predict', 'POST', { pid: truth.answer })).correct, true);
  await request('/simulation/predict', 'POST', { pid: 4242 }, 404);
  const stepped = await request('/simulation/step', 'POST');
  assert.equal(stepped.runningProcess, truth.answer);

  const single = await request('/simulation/multicore', 'POST', { cores: 1 });
  const quad = await request('/simulation/multicore', 'POST', { cores: 4, balance: 4, steal: true });
  assert.equal(single.speedup, 1);
  assert.ok(quad.metrics.makespan < single.metrics.makespan && quad.speedup > 1);
  assert.equal(quad.timelines.length, 4);
  assert.equal(quad.threads, 4);
  assert.ok(quad.hostCpus >= 1);
  const busy = quad.timelines.flat().reduce((a, s) => a + s.end - s.start, 0);
  assert.equal(busy, state.processes.reduce((a, p) => a + p.burst, 0));
  await request('/simulation/multicore', 'POST', { cores: 9 }, 400);

  /* Every core thread recorded its own wall-clock timeline, and stealing makes threads take turns. */
  const trace = quad.threadTrace;
  assert.deepEqual(trace.kinds, ['TURN', 'DISPATCH', 'EXECUTE', 'WAIT', 'BOOKKEEP']);
  assert.equal(trace.threads.length, 4);
  for (const spans of trace.threads) {
    assert.ok(spans.length > 0);
    for (const [kind, unit, , start, end] of spans) assert.ok(kind >= 0 && kind < 5 && unit >= 0 && end >= start);
  }
  const kindsSeen = new Set(trace.threads.flat().map(s => trace.kinds[s[0]]));
  for (const kind of ['TURN', 'DISPATCH', 'EXECUTE', 'BOOKKEEP']) assert.ok(kindsSeen.has(kind), kind);
});

test('trace replays the same workload under any policy for the duel', async t => {
  const request = await api(t, { seed: true, tickMs: 0 });
  const live = await request('/simulation/trace');
  const comparison = (await request('/simulation/comparison')).comparison;
  for (const algorithm of ['FCFS', 'SJF', 'RR', 'CFS', 'PRIORITY', 'MLFQ']) {
    const trace = await request(`/simulation/trace?algorithm=${algorithm}`);
    assert.equal(trace.algorithm, algorithm);
    assert.deepEqual(trace.pids, live.pids);
    /* Ready time in the lanes is the waiting time the comparison reports. */
    const waited = trace.lanes.reduce((sum, lane) => sum + lane.spans.filter(s => s.state === 'READY').reduce((a, s) => a + s.end - s.start, 0), 0);
    const expected = comparison.find(c => c.algorithm === algorithm).metrics.waiting;
    assert.ok(Math.abs(waited / trace.pids.length - expected) < 1e-6, algorithm);
  }
  await request('/simulation/trace?algorithm=NOPE', 'GET', undefined, 400);
  assert.equal((await request('/simulation/trace')).algorithm, live.algorithm);
});
