// Generates the landing page artwork (posters, process tiles, closing-card art) as SVG files.
// Usage: node client/scripts/landing-art.mjs client/src/assets/landing
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
mkdirSync(join(out, 'posters'), { recursive: true });
mkdirSync(join(out, 'tiles'), { recursive: true });

const W = 300, H = 400;
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = list => list[Math.floor(rand() * list.length)];

const font = `font-family="Inter Tight, Helvetica Neue, Arial, sans-serif"`;
const grain = id => `<filter id="${id}"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.16 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
const svg = (w, h, body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>${grain('g')}${defs}</defs>${body}<rect width="${w}" height="${h}" filter="url(#g)" fill="#fff"/></svg>\n`;
// Poster type is set edge to edge: every line is stretched or squeezed to the same measure.
const words = (lines, x, y, size, fill, weight = 800) => lines.map((line, i) =>
  `<text x="${x}" y="${y + i * size * 0.88}" ${font} font-size="${size}" font-weight="${weight}" textLength="${W - 2 * x}" lengthAdjust="spacingAndGlyphs" fill="${fill}">${line}</text>`).join('');
const small = (text, x, y, fill, anchor = 'start') =>
  `<text x="${x}" y="${y}" ${font} font-size="11" font-weight="600" letter-spacing="0.4" fill="${fill}" text-anchor="${anchor}">${text}</text>`;


const posters = {
  // Overview: a dashboard of tiles on green
  dashboard: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#1f8a4c"/>
    ${[[24, 24, 120, 92, '#c8f26b'], [156, 24, 120, 44, '#fff3d6'], [156, 76, 120, 140, '#0d3b22'], [24, 124, 120, 92, '#ff8a3d']].map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${c}"/>`).join('')}
    <circle cx="216" cy="146" r="40" fill="none" stroke="#c8f26b" stroke-width="12" stroke-dasharray="180 260" transform="rotate(-90 216 146)"/>
    ${words(['OVER', 'VIEW'], 22, 282, 78, '#fff3d6')}
    ${small('EVERY STATE · ONE CLOCK', 24, 380, '#c8f26b')}`),

  // Scheduler Inspector: a red-black tree on cobalt
  tree: () => {
    const nodes = [[150, 70, 'b'], [86, 140, 'r'], [214, 140, 'b'], [50, 210, 'b'], [122, 210, 'b'], [180, 210, 'r'], [250, 210, 'r']];
    const edges = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]];
    return svg(W, H, `
      <rect width="${W}" height="${H}" fill="#2836ff"/>
      ${edges.map(([a, b]) => `<line x1="${nodes[a][0]}" y1="${nodes[a][1]}" x2="${nodes[b][0]}" y2="${nodes[b][1]}" stroke="#fff" stroke-width="4"/>`).join('')}
      ${nodes.map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="24" fill="${c === 'r' ? '#ff3b3b' : '#0b0b12'}" stroke="#fff" stroke-width="4"/>`).join('')}
      ${words(['RED', 'BLACK'], 22, 292, 74, '#fff')}
      ${small('ROTATE · RECOLOUR · PICK', 24, 382, '#b8c0ff')}`);
  },

  // Lifecycle: state ring on yellow
  lifecycle: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#ffd400"/>
    <circle cx="150" cy="140" r="92" fill="none" stroke="#111" stroke-width="22"/>
    <circle cx="150" cy="140" r="92" fill="none" stroke="#ff4f1f" stroke-width="22" stroke-dasharray="120 460" transform="rotate(-30 150 140)"/>
    ${['NEW', 'READY', 'RUN', 'I/O', 'EXIT'].map((s, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; return `<text x="${150 + Math.cos(a) * 52}" y="${144 + Math.sin(a) * 52}" ${font} font-size="13" font-weight="800" text-anchor="middle" fill="#111">${s}</text>`; }).join('')}
    ${words(['LIFE', 'CYCLE'], 22, 292, 74, '#111')}
    ${small('NEW → READY → RUNNING → EXIT', 24, 382, '#111')}`),

  // CPU Timeline: Gantt bars on orange
  timeline: () => {
    const colors = ['#111', '#fff3d6', '#2836ff', '#ffd400'];
    let bars = '';
    for (let row = 0; row < 6; row++) {
      let x = 24;
      while (x < 270) {
        const w = 20 + Math.floor(rand() * 60);
        bars += `<rect x="${x}" y="${30 + row * 34}" width="${Math.min(w, 276 - x)}" height="24" rx="4" fill="${pick(colors)}"/>`;
        x += w + 6;
      }
    }
    return svg(W, H, `<rect width="${W}" height="${H}" fill="#ff5a1f"/>${bars}
      ${words(['GANTT'], 20, 316, 92, '#111')}
      ${small('WHO HELD THE CPU, AND WHEN', 24, 382, '#111')}`);
  },

  // Multi-core: four glowing dies on black
  multicore: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#0b0b0f"/>
    ${[[40, 34, '#c8f26b'], [160, 34, '#7ce0ff'], [40, 150, '#ff7ad9'], [160, 150, '#ffb547']].map(([x, y, c]) => `
      <rect x="${x - 10}" y="${y - 10}" width="120" height="120" rx="20" fill="${c}" opacity="0.18" filter="url(#blur)"/>
      <rect x="${x}" y="${y}" width="100" height="100" rx="14" fill="none" stroke="${c}" stroke-width="5"/>
      <rect x="${x + 30}" y="${y + 30}" width="40" height="40" rx="6" fill="${c}"/>`).join('')}
    ${words(['4 CORES'], 22, 322, 64, '#fff')}
    ${small('ONE REAL PTHREAD EACH', 24, 382, '#c8f26b')}`,
    `<filter id="blur"><feGaussianBlur stdDeviation="10"/></filter>`),

  // Performance: bar chart on pink
  performance: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#ff9bd2"/>
    ${[132, 94, 186, 176, 116, 198].map((h, i) => `<rect x="${28 + i * 42}" y="${230 - h}" width="32" height="${h}" rx="6" fill="${i === 1 ? '#111' : '#fff'}"/>`).join('')}
    <line x1="22" y1="232" x2="278" y2="232" stroke="#111" stroke-width="3"/>
    ${words(['SIX', 'POLICIES'], 22, 300, 58, '#111')}
    ${small('LOWER WAIT WINS', 24, 382, '#111')}`),

  // Duel: two overlapping discs on red
  duel: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#e8261f"/>
    <circle cx="110" cy="140" r="84" fill="#ffd400"/>
    <circle cx="190" cy="140" r="84" fill="#2836ff" style="mix-blend-mode:multiply"/>
    <text x="150" y="160" ${font} font-size="56" font-weight="900" text-anchor="middle" fill="#fff">VS</text>
    ${words(['DUEL'], 20, 318, 104, '#fff3d6')}
    ${small('TWO POLICIES · SAME JOBS', 24, 382, '#fff3d6')}`),

  // Data Structure Lab: a heap of dots on lavender
  lab: () => {
    let dots = '';
    for (let level = 0; level < 5; level++) {
      const count = 2 ** level, gap = 252 / count;
      for (let i = 0; i < count; i++) dots += `<circle cx="${24 + gap * (i + 0.5)}" cy="${40 + level * 44}" r="${15 - level * 2.4}" fill="${level % 2 ? '#111' : '#ff5a1f'}"/>`;
    }
    return svg(W, H, `<rect width="${W}" height="${H}" fill="#c9b8ff"/>${dots}
      ${words(['HEAP', 'HASH'], 22, 292, 72, '#111')}
      ${small('POKE THE STRUCTURES', 24, 382, '#111')}`);
  },

  // Mission Control: a fluffy orbit on deep blue
  mission: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#1b4dff"/>
    <ellipse cx="150" cy="150" rx="128" ry="52" fill="none" stroke="#cfe0ff" stroke-width="3" transform="rotate(-18 150 150)"/>
    <ellipse cx="150" cy="150" rx="96" ry="30" fill="none" stroke="#cfe0ff" stroke-width="2" opacity="0.6" transform="rotate(24 150 150)"/>
    <g filter="url(#fluff)"><circle cx="150" cy="150" r="58" fill="#fff"/></g>
    <circle cx="262" cy="118" r="12" fill="#ffd400"/><circle cx="62" cy="196" r="8" fill="#ff9bd2"/>
    ${words(['ORBIT'], 22, 330, 86, '#fff')}
    ${small('3D · SOUND · SKYLINE', 24, 382, '#cfe0ff')}`,
    `<filter id="fluff" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="26"/><feGaussianBlur stdDeviation="1.4"/></filter>`)
};
// One poster per scheduling policy, for the duel. No random numbers here, so the other assets stay the same.
const policyPosters = {
  // First come, first served: a queue marching right
  FCFS: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#ffd400"/>
    ${[0, 1, 2, 3, 4].map(i => `<rect x="${22 + i * 52}" y="${86 + (i % 2) * 6}" width="44" height="88" rx="10" fill="${i === 4 ? '#ff5a1f' : '#111'}"/>`).join('')}
    <path d="M30 214 H262 M244 198 L264 214 L244 230" fill="none" stroke="#111" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    ${words(['FIRST', 'COME'], 22, 300, 66, '#111')}
    ${small('FRONT OF THE FIFO QUEUE', 24, 382, '#111')}`),
  // Shortest job first: bars sorted short to long
  SJF: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#c8f26b"/>
    ${[34, 62, 96, 134, 178].map((h, i) => `<rect x="${28 + i * 50}" y="${230 - h}" width="38" height="${h}" rx="8" fill="${i === 0 ? '#2836ff' : '#111'}"/>`).join('')}
    ${words(['SHORT', 'FIRST'], 22, 300, 66, '#111')}
    ${small('SHORTEST REMAINING BURST', 24, 382, '#111')}`),
  // Round Robin: a ring of equal slices and a clock hand
  RR: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#ff5a1f"/>
    ${Array.from({ length: 6 }, (_, i) => { const a1 = i * Math.PI / 3 - Math.PI / 2, a2 = a1 + Math.PI / 3 - 0.08;
      return `<path d="M150 140 L${150 + 92 * Math.cos(a1)} ${140 + 92 * Math.sin(a1)} A92 92 0 0 1 ${150 + 92 * Math.cos(a2)} ${140 + 92 * Math.sin(a2)}Z" fill="${['#111', '#fff3d6', '#ffd400'][i % 3]}"/>`; }).join('')}
    <circle cx="150" cy="140" r="30" fill="#ff5a1f"/>
    <path d="M150 140 L150 76" stroke="#ff5a1f" stroke-width="10" stroke-linecap="round"/>
    ${words(['ROUND', 'ROBIN'], 22, 300, 66, '#111')}
    ${small('A FIXED SLICE EACH, IN TURN', 24, 382, '#111')}`),
  // Fair scheduler: near-equal virtual runtimes
  CFS: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#2836ff"/>
    ${[150, 142, 156, 146, 152].map((h, i) => `<rect x="${32 + i * 48}" y="${222 - h}" width="34" height="${h}" rx="17" fill="${i === 1 ? '#c8f26b' : '#fff'}"/>`).join('')}
    <line x1="22" y1="72" x2="278" y2="72" stroke="#c8f26b" stroke-width="3" stroke-dasharray="8 8"/>
    ${words(['FAIR', 'SHARE'], 22, 300, 66, '#fff')}
    ${small('LOWEST VIRTUAL RUNTIME', 24, 382, '#c9cdff')}`),
  // Priority with aging: tiers with a crown on top
  PRIORITY: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#ff9bd2"/>
    ${[0, 1, 2, 3].map(i => `<rect x="${110 - i * 30}" y="${84 + i * 38}" width="${80 + i * 60}" height="30" rx="8" fill="${i === 0 ? '#111' : '#fff'}"/>`).join('')}
    <path d="M118 74 L124 44 L138 62 L150 36 L162 62 L176 44 L182 74Z" fill="#ffd400" stroke="#111" stroke-width="4" stroke-linejoin="round"/>
    ${words(['PRIO', 'RITY'], 22, 300, 66, '#111')}
    ${small('MOST URGENT FIRST, WITH AGING', 24, 382, '#111')}`),
  // Multilevel feedback: stairs a process falls down
  MLFQ: () => svg(W, H, `
    <rect width="${W}" height="${H}" fill="#8a2be2"/>
    ${[0, 1, 2].map(i => `<rect x="${26 + i * 70}" y="${70 + i * 52}" width="${248 - i * 70}" height="40" rx="10" fill="${['#fff', '#c9b8ff', '#ff9bd2'][i]}"/>`).join('')}
    <circle cx="58" cy="52" r="15" fill="#ffd400"/>
    <path d="M78 54 C 110 50, 118 96, 140 110" fill="none" stroke="#ffd400" stroke-width="4" stroke-dasharray="6 7" stroke-linecap="round"/>
    ${words(['MULTI', 'LEVEL'], 22, 300, 66, '#fff')}
    ${small('HIGHEST NON-EMPTY QUEUE', 24, 382, '#e6dcff')}`)
};
for (const [name, make] of Object.entries(posters)) writeFileSync(join(out, 'posters', `${name}.svg`), make());
for (const [name, make] of Object.entries(policyPosters)) writeFileSync(join(out, 'posters', `policy-${name.toLowerCase()}.svg`), make());

// Process tiles: small characters, each a different process, for the cloud and the marquee.
const bgs = ['#ff5a1f', '#2836ff', '#ffd400', '#1f8a4c', '#ff9bd2', '#c9b8ff', '#0b0b0f', '#e8261f', '#7ce0ff', '#c8f26b', '#fff3d6', '#8a2be2'];
const inks = { '#ffd400': '#111', '#ff9bd2': '#111', '#c9b8ff': '#111', '#7ce0ff': '#111', '#c8f26b': '#111', '#fff3d6': '#111' };
const motifs = [
  (bg, ink, pid) => `<rect x="40" y="46" width="120" height="110" rx="26" fill="${ink}"/><circle cx="78" cy="96" r="12" fill="${bg}"/><circle cx="122" cy="96" r="12" fill="${bg}"/><rect x="82" y="124" width="36" height="8" rx="4" fill="${bg}"/>${[60, 84, 108, 132].map(x => `<rect x="${x}" y="30" width="8" height="18" rx="2" fill="${ink}"/><rect x="${x}" y="152" width="8" height="18" rx="2" fill="${ink}"/>`).join('')}`,
  (bg, ink) => { let d = ''; for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) d += `<circle cx="${28 + x * 24}" cy="${28 + y * 24}" r="${3 + ((x * y + x) % 5) * 1.6}" fill="${ink}"/>`; return d; },
  (bg, ink) => [0, 1, 2, 3, 4].map(i => `<circle cx="100" cy="100" r="${86 - i * 17}" fill="none" stroke="${ink}" stroke-width="7"/>`).join(''),
  (bg, ink, pid) => `<text x="100" y="128" ${font} font-size="76" font-weight="900" letter-spacing="-5" text-anchor="middle" fill="${ink}">${pid}</text>`,
  (bg, ink) => `<circle cx="100" cy="88" r="44" fill="${ink}"/><path d="M36 196 C 40 130, 160 130, 164 196Z" fill="${ink}"/><circle cx="84" cy="84" r="7" fill="${bg}"/><circle cx="116" cy="84" r="7" fill="${bg}"/>`,
  (bg, ink) => Array.from({ length: 6 }, (_, i) => `<rect x="${20 + i * 28}" y="${40 + (i % 3) * 22}" width="18" height="${120 - (i % 3) * 22}" rx="9" fill="${ink}"/>`).join(''),
  (bg, ink) => `<path d="M100 20 L180 100 L100 180 L20 100Z" fill="none" stroke="${ink}" stroke-width="10"/><circle cx="100" cy="100" r="28" fill="${ink}"/>`,
  (bg, ink) => `<g filter="url(#fl)"><circle cx="100" cy="100" r="60" fill="${ink}"/></g>`
];
for (let i = 0; i < 24; i++) {
  const bg = bgs[i % bgs.length], ink = inks[bg] ?? '#fff';
  const motif = motifs[(i * 5) % motifs.length];
  writeFileSync(join(out, 'tiles', `t${String(i).padStart(2, '0')}.svg`), svg(200, 200,
    `<rect width="200" height="200" fill="${bg}"/>${motif(bg, ink, 101 + i)}`,
    `<filter id="fl" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="3"/><feDisplacementMap in="SourceGraphic" scale="30"/></filter>`));
}

// Big feature artwork for the two closing cards.
writeFileSync(join(out, 'engine.svg'), svg(600, 640, `
  <rect width="600" height="640" fill="#e0145c"/>
  <circle cx="420" cy="230" r="170" fill="#ff4f8b" opacity="0.6"/>
  <g transform="translate(300 230) rotate(-12)">
    <rect x="-150" y="-150" width="300" height="300" rx="34" fill="#0b0b0f"/>
    <rect x="-82" y="-82" width="164" height="164" rx="18" fill="none" stroke="#ff9bd2" stroke-width="8"/>
    <rect x="-40" y="-40" width="80" height="80" rx="10" fill="#c8f26b"/>
    ${[-110, -55, 0, 55, 110].map(o => `<rect x="${o - 7}" y="-190" width="14" height="40" rx="4" fill="#0b0b0f"/><rect x="${o - 7}" y="150" width="14" height="40" rx="4" fill="#0b0b0f"/><rect x="-190" y="${o - 7}" width="40" height="14" rx="4" fill="#0b0b0f"/><rect x="150" y="${o - 7}" width="40" height="14" rx="4" fill="#0b0b0f"/>`).join('')}
  </g>`));
writeFileSync(join(out, 'duel.svg'), svg(600, 640, `
  <rect width="600" height="640" fill="#f6f6f4"/>
  <g filter="url(#petal)">
    ${Array.from({ length: 9 }, (_, i) => `<ellipse cx="430" cy="120" rx="150" ry="52" fill="${['#ff5a1f', '#c9b8ff', '#ff9bd2', '#ffd400', '#8a2be2'][i % 5]}" transform="rotate(${i * 40} 430 200)" opacity="0.92"/>`).join('')}
    <circle cx="430" cy="200" r="54" fill="#e8261f"/>
  </g>
  <path d="M430 250 C 420 420, 300 420, 330 560 S 520 640, 470 500" fill="none" stroke="#ff5a1f" stroke-width="22" stroke-linecap="round" filter="url(#soft)"/>`,
  `<filter id="petal" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2"/><feDisplacementMap in="SourceGraphic" scale="40"/></filter><filter id="soft"><feGaussianBlur stdDeviation="3"/></filter>`));
console.log('done');
