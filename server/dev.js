import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { startServer } from './index.js';

const api = await startServer();
const vite = await createServer({ configFile: fileURLToPath(new URL('../client/vite.config.js', import.meta.url)) });
await vite.listen();
vite.printUrls();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => vite.close());
api.on('error', () => vite.close());
