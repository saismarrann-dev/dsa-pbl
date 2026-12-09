import { Router } from 'express';
import { EngineError } from '../cBridge.js';
import { object, integer, validateProcess } from '../middleware/validation.js';

export function apiRouter(bridge) {
  const router = Router();
  const send = (command, status = 200) => async (req, res) => {
    const payload = typeof command === 'function' ? command(req) : command;
    res.status(status).json(await bridge.request(payload));
  };
  const state = () => bridge.request({ op: 'state' });
  const algorithms = ['FCFS', 'SJF', 'RR', 'CFS', 'PRIORITY', 'MLFQ'];

  router.get('/processes', async (_req, res) => res.json({ processes: (await state()).processes }));
  router.post('/processes', send(req => ({ op: 'add', ...validateProcess(req.body) }), 201));
  const routePid = req => integer({ pid: /^\d+$/.test(req.params.pid) ? Number(req.params.pid) : NaN }, 'pid', 1, 999999);
  router.put('/processes/:pid', send(req => {
    const body = object(req.body);
    if (body.rewind !== undefined && typeof body.rewind !== 'boolean') {
      throw new EngineError('rewind must be true or false.', 400);
    }
    return { op: 'replace', oldPid: routePid(req), ...validateProcess(body), rewind: Number(body.rewind === true) };
  }));
  router.delete('/processes/:pid', send(req => ({
    op: 'remove',
    pid: routePid(req)
  })));

  router.get('/simulation/state', send({ op: 'state' }));
  router.get('/simulation/tree', async (_req, res) => {
    const { tree, treeValid, treeHeight, frames } = await state();
    res.json({ tree, treeValid, treeHeight, frames });
  });
  router.get('/simulation/statistics', async (_req, res) => res.json({ metrics: (await state()).metrics }));
  router.get('/simulation/comparison', send({ op: 'compare' }));
  router.get('/simulation/trace', send(req => {
    const { algorithm } = req.query;
    if (algorithm === undefined) return { op: 'trace' };
    if (!algorithms.includes(algorithm)) throw new EngineError('Unknown scheduling algorithm.', 400);
    return { op: 'trace', algorithm };
  }));
  router.post('/simulation/predict', send(req => ({ op: 'predict', pid: integer(object(req.body), 'pid', 0, 999999, 0) })));
  router.post('/simulation/multicore', send(req => {
    const body = object(req.body);
    if (body.steal !== undefined && typeof body.steal !== 'boolean') throw new EngineError('steal must be true or false.', 400);
    return { op: 'smp', cores: integer(body, 'cores', 1, 4, 2), balance: integer(body, 'balance', 0, 64, 0), steal: Number(body.steal === true) };
  }));
  for (const op of ['start', 'pause', 'resume', 'step', 'back', 'reset', 'sample', 'clear']) {
    router.post(`/simulation/${op}`, send({ op }));
  }
  router.post('/simulation/workload', send(req => {
    const { preset } = object(req.body);
    if (!['mixed', 'convoy', 'interactive', 'aging'].includes(preset)) {
      throw new EngineError('Unknown workload preset.', 400);
    }
    return { op: 'workload', preset };
  }));
  router.post('/simulation/algorithm', send(req => {
    const body = object(req.body);
    if (!algorithms.includes(body.algorithm)) {
      throw new EngineError('Unknown scheduling algorithm.', 400);
    }
    return { op: 'configure', algorithm: body.algorithm,
      quantum: body.quantum === undefined ? undefined : integer(body, 'quantum', 1, 64),
      switchCost: body.switchCost === undefined ? undefined : integer(body, 'switchCost', 0, 8) };
  }));

  router.get('/lab/example/:algorithm', send(req => ({ op: 'labExample', algorithm: req.params.algorithm })));
  router.get('/lab', send({ op: 'labState' }));
  router.post('/lab', send(req => {
    const body = object(req.body);
    if (body.action === 'reset') return { op: 'lab', action: 'reset' };
    if (!['tree', 'heap', 'hash', 'queue', 'circular'].includes(body.kind) ||
        !['insert', 'delete', 'search', 'extract', 'peek'].includes(body.action)) {
      throw new EngineError('Unknown lab structure or operation.', 400);
    }
    const needsPid = ['insert', 'delete', 'search'].includes(body.action);
    return {
      op: 'lab', kind: body.kind, action: body.action,
      pid: needsPid ? integer(body, 'pid', 1, 999999) : undefined,
      key: integer(body, 'key', 0, 4096, 0)
    };
  }));
  router.use((_req, res) => res.status(404).json({ error: 'Unknown API endpoint.' }));
  return router;
}
