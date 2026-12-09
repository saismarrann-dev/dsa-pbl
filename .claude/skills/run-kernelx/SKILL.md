---
name: run-kernelx
description: Build, run, and drive KernelX Pro (C scheduler engine + Express API + Vite/React UI). Use when asked to start or run the app, build the engine, run its tests, take a screenshot of a page (landing, dashboard, timeline, duel...), click through the UI, or check a change works in the running app.
---

KernelX is a C engine (`build/kernelx-engine.exe`) spawned by an Express API on :3001, with a Vite dev UI on :5173. Start the server in the background, then drive the UI with `.claude/skills/run-kernelx/driver.mjs`. It's a dependency-free headless Chrome/Edge driver that speaks the DevTools protocol, reads a command script on stdin and writes screenshots. Use `curl` for the API.

Verified on Windows 11 under Git Bash, with Node 24, MinGW gcc at `C:\MinGW\bin` and Chrome installed. All paths are relative to the repo root.

## Setup

```bash
npm install          # also repairs a half-installed node_modules/vite (see Troubleshooting)
```

## Build

```bash
node scripts/make.mjs engine    # -> build/kernelx-engine.exe ("Nothing to be done" if current)
```

`scripts/make.mjs` runs `make`, or `mingw32-make` when `make` isn't installed. On Windows the Makefile picks `gcc` and the `.exe` suffix itself. Every npm script goes through the wrapper.

## Run (agent path)

Start the API and Vite. Leave this running in the background:

```bash
npm run dev > "$TEMP/kernelx-dev.log" 2>&1     # run_in_background; builds the engine first
timeout 60 bash -c 'until curl -sf http://127.0.0.1:5173/ >/dev/null && curl -sf http://127.0.0.1:3001/api/simulation/state >/dev/null; do sleep 1; done' && echo READY
```

Drive the UI. This script resets the clock, steps 3 CPU units, takes a screenshot and checks the console:

```bash
node .claude/skills/run-kernelx/driver.mjs "$TEMP/kernelx-shots" <<'EOF'
nav http://127.0.0.1:5173/#dashboard
wait-enabled Step forward
click-text Step forward
wait-enabled Reset
click-text Reset
wait-text t = 00
wait-enabled Step forward
click-text Step forward
wait-enabled Step forward
click-text Step forward
wait-enabled Step forward
click-text Step forward
wait-text t = 03
shot dashboard-t3
errors
EOF
```

When it succeeds, the driver prints `saved …\dashboard-t3.png` and `no console errors`, and exits with 0. Open the PNG with Read and look at it.

| command | what it does |
|---|---|
| `nav <url>` | Load a URL and wait for `readyState=complete`. |
| `wait-text <text>` | Wait up to 15 s for `document.body.innerText` to contain the text. |
| `wait-enabled <text>` | Wait for a visible button or link containing the text that isn't `disabled`. |
| `click-text <text>` | Click the first visible button or link containing the text. |
| `eval <js>` | Print a JSON result. Promises are awaited, so `fetch('/api/...')` works. |
| `shot <name>` | Save a 1440×900 PNG to `<outDir>/<name>.png`. Default outDir: `%TEMP%/kernelx-shots`. |
| `errors` | List console errors and exceptions; the script exits with 1 if there are any. A favicon 404 is ignored. |
| `sleep <ms>` | Fixed pause. Use it only for animations. |

Pages are hash routes: `#home` (the landing page), `#dashboard`, `#tree`, `#lifecycle`, `#multicore`, `#timeline`, `#performance`, `#duel`, `#lab` and `#mission`.

API smoke test. The routes are in `server/routes/api.js`:

```bash
curl -s http://127.0.0.1:3001/api/simulation/state | head -c 300
curl -s http://127.0.0.1:3001/api/simulation/comparison | head -c 300
```

Stop both servers by killing their port listeners (PowerShell):

```powershell
Get-NetTCPConnection -LocalPort 3001,5173 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

## Run (human path)

Run `npm run dev` and open http://127.0.0.1:5173/. Stop it with Ctrl-C.

## Test

```bash
npm test     # C tests (3 PASS lines), then the engine build, then 11 API tests
```

Stop the dev server before running this after you change C sources; see Gotchas.

## Gotchas

- **You can't rebuild the engine while the server is running.** Windows locks the running exe, so you get `ld.exe: cannot open output file build/kernelx-engine.exe: Permission denied`. Stop the server (see the PowerShell command above), rebuild, then start it again.
- **Step forward is disabled while each request is in flight.** Three `click-text Step forward` in a row advance the clock only once. Put `wait-enabled Step forward` before every click.
- **The clock renders with spaces: `t = 03`, not `t=03`.** The screenshot shows `t=03` because of letter spacing, but `wait-text` has to match the innerText, which has the spaces.
- **A `nav` to the URL the page is already on does nothing.** Hash-only navigation doesn't remount the app, so state changed behind the page's back (for example a `fetch('/api/simulation/reset')` in `eval`) never shows up. Reset with the UI's **Reset** button, or `nav` to a different hash first.
- **Simulation state lives in the server process and is shared by every tab and by curl.** Whatever the driver steps stays stepped. Click **Reset** at the start of a script so it is reproducible.

## Troubleshooting

- **`'make' is not recognized` or `CreateProcess(NULL, cc ...) failed`**: something called `make` directly instead of `node scripts/make.mjs`. Use the wrapper; the Makefile handles `gcc` on Windows.
- **`Cannot find package '...\node_modules\vite\index.js' imported from server\dev.js`**: `node_modules/vite` only contained `dist/`. Running `npm install` fixed it ("changed 52 packages").
- **The driver prints `No Chrome/Edge found`**: set `CHROME=/path/to/chrome.exe`. It checks Chrome first, then Edge (x86).
