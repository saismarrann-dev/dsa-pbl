import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const program = fileURLToPath(new URL('../build/kernelx-engine', import.meta.url));
const statusByCode = { INVALID: 400, CONFLICT: 409, NOT_FOUND: 404, INTERNAL: 500 };

export class EngineError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.status = status;
  }
}

export function createBridge() {
  const child = spawn(program, [], { stdio: ['pipe', 'pipe', 'inherit'] });
  const pending = [];
  let failure;
  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });

  function shutdown(message) {
    if (failure) return;
    failure = new EngineError(message);
    for (const item of pending.splice(0)) {
      clearTimeout(item.timeout);
      item.reject(failure);
    }
    child.kill();
  }

  child.once('error', () => shutdown('Could not launch the C engine. Run make engine.'));
  child.once('close', () => shutdown('The C engine exited.'));
  child.stdin.on('error', () => shutdown('Could not write to the C engine.'));
  reader.on('line', (line) => {
    if (failure) return;
    let reply;
    try {
      reply = JSON.parse(line);
    } catch {
      shutdown('The C engine returned invalid JSON.');
      return;
    }
    const item = pending.shift();
    if (!item) {
      shutdown('The C engine returned an unsolicited response.');
      return;
    }
    clearTimeout(item.timeout);
    if (reply.ok) item.resolve(reply);
    else item.reject(new EngineError(reply.error, statusByCode[reply.code] ?? 500));
  });

  return {
    request(command) {
      if (failure) return Promise.reject(failure);
      if (pending.length >= 32) return Promise.reject(new EngineError('The engine is busy. Try again.'));
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => shutdown('The C engine did not respond in time.'), 5000);
        pending.push({ resolve, reject, timeout });
        child.stdin.write(JSON.stringify(command) + '\n');
      });
    },
    close() {
      shutdown('The C engine was closed.');
      reader.close();
    }
  };
}
