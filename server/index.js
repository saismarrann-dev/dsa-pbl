import express from 'express';
import { fileURLToPath } from 'node:url';
import { createBridge } from './cBridge.js';
import { apiRouter } from './routes/api.js';

const dist = fileURLToPath(new URL('../client/dist/', import.meta.url));

export async function createApplication({ seed = true, tickMs = 280 } = {}) {
  const bridge = createBridge();
  try {
    if (seed) await bridge.request({ op: 'sample' });
  } catch (error) {
    bridge.close();
    throw error;
  }
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', express.json({ limit: '8kb' }), apiRouter(bridge));
  app.use(express.static(dist));
  app.use((error, _req, res, _next) => {
    const status = error.status ?? 500;
    res.status(status).json({ error: status === 500 ? 'Internal server error.' :
      error.type === 'entity.parse.failed' ? 'Invalid JSON request body.' : error.message });
  });

  let polling = false;
  const interval = tickMs > 0 ? setInterval(async () => {
    if (polling) return;
    polling = true;
    try {
      await bridge.request({ op: 'tick' });
    } catch (error) {
      console.error(error.message);
      clearInterval(interval);
    } finally {
      polling = false;
    }
  }, tickMs) : null;
  interval?.unref();
  return {
    app,
    close() {
      clearInterval(interval);
      bridge.close();
    }
  };
}

/* HOST stays on loopback by default; hosts such as Render set HOST=0.0.0.0 to accept outside traffic. */
export async function startServer(port = Number(process.env.PORT ?? 3001), host = process.env.HOST ?? '127.0.0.1') {
  const application = await createApplication();
  const server = application.app.listen(port, host, () => {
    console.log(`KernelX API and production dashboard: http://${host}:${port}`);
  });
  server.on('close', application.close);
  server.on('error', error => {
    application.close();
    console.error(error.message);
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
