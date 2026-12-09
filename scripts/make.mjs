// Runs `make` with the given arguments, falling back to MinGW's `mingw32-make` on Windows,
// where plain `make` usually isn't installed.
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
for (const tool of ['make', 'mingw32-make']) {
  const result = spawnSync(tool, args, { stdio: 'inherit' });
  if (result.error?.code === 'ENOENT') continue;
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
console.error('Neither make nor mingw32-make was found on PATH. Install GNU make (MinGW on Windows).');
process.exit(1);
