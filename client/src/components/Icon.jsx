const paths = {
  chip: 'M7 7h10v10H7zM3 9h4m-4 6h4m10-6h4m-4 6h4M9 3v4m6-4v4M9 17v4m6-4v4M10 10h4v4h-4z',
  dashboard: 'M3 3h7v7H3zM14 3h7v4h-7zM14 11h7v10h-7zM3 14h7v7H3z',
  tree: 'M12 7v4M5 17v-4h14v4M9 3h6v4H9zM2 17h6v4H2zM16 17h6v4h-6z',
  timeline: 'M4 5h9v4H4zM9 11h10v4H9zM15 17h6v4h-6z',
  chart: 'M4 3v17h17M8 15v-4m5 4V6m5 9V9',
  layers: 'm12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
  plus: 'M12 5v14M5 12h14',
  play: 'm8 5 12 7-12 7z',
  step: 'm5 5 11 7-11 7zM19 5v14',
  pause: 'M8 5v14m8-14v14',
  reset: 'M3 11a9 9 0 1 1 2.3 7M3 5v6h6',
  arrow: 'M7 17 17 7M7 7h10v10',
  left: 'm14 6-6 6 6 6',
  right: 'm10 6 6 6-6 6',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-16v6l4 2',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  check: 'm5 12 4 4L19 6',
  pulse: 'M2 12h5l3-7 4 14 3-7h5',
  search: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 6 6',
  edit: 'm4 16-1 5 5-1L21 7l-4-4zm11-11 4 4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  delete: 'M3 6h18M8 6V3h8v3m3 0-1 15H6L5 6m5 4v7m4-7v7',
  close: 'm6 6 12 12M18 6 6 18',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  sort: 'm8 9 4-4 4 4m-8 6 4 4 4-4',
  cores: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
  duel: 'M4 4l10 10m-3 1 4-4M4 4h4M4 4v4m16-4L10 14m3 1-4-4m11-7h-4m4 0v4M6 18l-2 2m14-2 2 2',
  cycle: 'M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9M18 3v4h-4M6 21v-4h4',
  shield: 'M12 22c-5-2-8-5-8-10V5l8-3 8 3v7c0 5-3 8-8 10Zm-3-10 2 2 4-4'
};

export default function Icon({ name, size = 18 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
