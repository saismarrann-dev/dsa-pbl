import { EngineError } from '../cBridge.js';

export function integer(group, key, min, max, fallback) {
  const value = group[key] === undefined ? fallback : group[key];
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new EngineError(`${key} must be an integer from ${min} to ${max}.`, 400);
  }
  return value;
}

export function object(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new EngineError('Expected a JSON object.', 400);
  }
  return body;
}

export function validateProcess(body) {
  const p = object(body);
  const name = typeof p.name === 'string' ? p.name.trim() : '';
  if (!name || Buffer.byteLength(name) > 64 || /[\x00-\x1f\x7f]/.test(name)) {
    throw new EngineError('Process name must contain 1–64 UTF-8 bytes of printable text.', 400);
  }
  const burst = integer(p, 'burst', 1, 256);
  const blockAt = integer(p, 'blockAt', 0, burst - 1, 0);
  const ioTime = integer(p, 'ioTime', 0, 4096, 0);
  if (Boolean(blockAt) !== Boolean(ioTime)) {
    throw new EngineError('Enter both I/O fields, or leave both at zero.', 400);
  }
  return {
    pid: integer(p, 'pid', 1, 999999), name, burst, blockAt, ioTime,
    arrival: integer(p, 'arrival', 0, 4096, 0),
    weight: integer(p, 'weight', 1, 10000, 1024),
    priority: integer(p, 'priority', -20, 19, 0)
  };
}
