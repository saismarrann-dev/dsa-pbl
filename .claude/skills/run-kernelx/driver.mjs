#!/usr/bin/env node
// Headless Chrome/Edge driver for KernelX. No npm deps: speaks the DevTools
// protocol over Node's built-in WebSocket (Node >= 22).
//
//   node .claude/skills/run-kernelx/driver.mjs [outDir] < script.txt
//
// Script: one command per line, '#' comments allowed.
//   nav <url>                 load a URL (hash routes: http://127.0.0.1:5173/#dashboard)
//   wait-text <text>          wait (15 s) until the page's visible text contains <text>
//   click-text <text>         click the first visible <button>/<a> whose text includes <text>
//   wait-enabled <text>       wait until that button exists and is not disabled
//   eval <js expression>      print the JSON result
//   sleep <ms>                fixed pause (only for animations; prefer wait-text)
//   shot <name>               full-viewport PNG -> <outDir>/<name>.png
//   errors                    print console errors / uncaught exceptions so far (exit 1 at end if any)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const outDir = resolve(process.argv[2] ?? join(tmpdir(), 'kernelx-shots'));
mkdirSync(outDir, { recursive: true });

const candidates = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const chrome = candidates.find(p => existsSync(p));
if (!chrome) { console.error('No Chrome/Edge found; set CHROME=/path/to/browser'); process.exit(2); }

const profile = mkdtempSync(join(tmpdir(), 'kernelx-chrome-'));
const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1440,900', '--hide-scrollbars', 'about:blank'],
  { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 15000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`timeout: ${what}`); await sleep(150); }
}

// Chrome writes the chosen port to DevToolsActivePort in the profile dir.
const port = await until(() => {
  try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { return null; }
}, 20000, 'browser start');
const targets = await until(async () => {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  return list.find(t => t.type === 'page');
}, 10000, 'page target');

const ws = new WebSocket(targets.webSocketDebuggerUrl);
await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
let seq = 0; const pending = new Map(); const errors = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id && pending.has(m.id)) { const { ok, bad } = pending.get(m.id); pending.delete(m.id); m.error ? bad(new Error(m.error.message)) : ok(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
};
const isNoise = e => /favicon.ico/.test(e);
const send = (method, params = {}) => new Promise((ok, bad) => { const id = ++seq; pending.set(id, { ok, bad }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

const findButton = text => `[...document.querySelectorAll('button,a,[role=button]')]
  .find(e => e.offsetParent !== null && e.textContent.replace(/\\s+/g,' ').includes(${JSON.stringify(text)}))`;

const commands = {
  async nav(url) { await send('Page.navigate', { url }); await until(() => evaluate('document.readyState === "complete"'), 20000, 'load'); },
  async 'wait-text'(text) { await until(() => evaluate(`document.body?.innerText.includes(${JSON.stringify(text)})`), 15000, `text "${text}"`); },
  async 'wait-enabled'(text) { await until(() => evaluate(`(b => b && !b.disabled)(${findButton(text)})`), 15000, `enabled "${text}"`); },
  async 'click-text'(text) {
    const ok = await evaluate(`(b => { if (!b) return false; b.scrollIntoView({block:'center'}); b.click(); return true; })(${findButton(text)})`);
    if (!ok) throw new Error(`no visible button/link with text "${text}"`);
  },
  async eval(expr) { console.log(JSON.stringify(await evaluate(expr))); },
  async sleep(ms) { await sleep(Number(ms)); },
  async shot(name) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const file = join(outDir, `${name || 'shot'}.png`); writeFileSync(file, Buffer.from(data, 'base64')); console.log(`saved ${file}`);
  },
  async errors() { console.log(errors.filter(e => !isNoise(e)).length ? errors.filter(e => !isNoise(e)).map(e => `ERROR ${e}`).join('\n') : 'no console errors'); },
};

const script = readFileSync(0, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
let status = 0;
try {
  for (const line of script) {
    const [cmd, ...rest] = line.split(' '); const arg = rest.join(' ');
    if (!commands[cmd]) throw new Error(`unknown command: ${cmd}`);
    console.log(`> ${line}`); await commands[cmd](arg);
  }
  if (script.some(l => l === 'errors') && errors.some(e => !isNoise(e))) status = 1;
} catch (e) { console.error(`FAILED: ${e.message}`); status = 1; }
finally {
  ws.close(); browser.kill();
  await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
process.exit(status);
