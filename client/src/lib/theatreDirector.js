/* Theatre.js camera director for the Process orbit.
   Each camera shot is a Theatre object (position, look-at target, field of view, hold time).
   The director picks a shot from the engine events of the current step; Theatre Studio, loaded
   on demand and kept hidden until "Edit shots", lets anyone reframe the shots visually, and
   persists those edits in the browser. */

const shotDefaults = {
  wide: { note: 'Default framing of the whole system', position: [0, 7.5, 13.5], lookAt: [0, 0, 0], fov: 45, hold: 0 },
  core: { note: 'Dispatch and context switch: close on the CPU core', position: [3.4, 2.4, 4.8], lookAt: [0, 0, 0], fov: 38, hold: 1.4 },
  io: { note: 'I/O block and wake-up: pan to the I/O belt', position: [10.5, 3.6, 8.5], lookAt: [5.2, -0.5, 5], fov: 42, hold: 1.6 },
  halo: { note: 'Process exit: tilt up to the finished halo', position: [0, 1.2, 8], lookAt: [0, 3.4, 0], fov: 50, hold: 1.8 },
  idle: { note: 'CPU idle: look down on the empty core', position: [0, 16, 0.5], lookAt: [0, 0, 0], fov: 48, hold: 1.4 }
};

/* Which shot an event deserves, most important first. */
const shotForEvent = [['COMPLETE', 'halo'], ['BLOCK', 'io'], ['WAKE', 'io'], ['SWITCH', 'core'], ['DISPATCH', 'core'], ['IDLE', 'idle']];
export function pickShot(events) {
  for (const [kind, shot] of shotForEvent) if (events.some(e => e.kind === kind)) return shot;
  return null;
}

let loading = null;

/* Theatre Studio polls updates.theatrejs.com for new versions and offers no switch to turn that off.
   Answer that one URL locally so the app never contacts an outside server; all other requests pass. */
function blockUpdateCheck() {
  if (window.__kernelxFetchGuard) return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input?.url ?? '';
    if (url.startsWith('https://updates.theatrejs.com/')) return Promise.resolve(new Response(null, { status: 503 }));
    return nativeFetch(input, init);
  };
  window.__kernelxFetchGuard = true;
}

export function loadDirector() {
  if (loading) return loading;
  loading = (async () => {
    /* Load order matters: core first, then initialise Studio, and only then create the project,
       so shots edited in Studio are restored from storage. */
    const { getProject, types } = await import('@theatre/core');
    blockUpdateCheck();
    const studio = (await import('@theatre/studio')).default;
    studio.initialize();
    studio.ui.hide();
    const sheet = getProject('KernelX Mission Control').sheet('Process orbit camera');
    const vector = ([x, y, z]) => types.compound({
      x: types.number(x, { range: [-30, 30] }), y: types.number(y, { range: [-10, 30] }), z: types.number(z, { range: [-30, 30] })
    });
    const shots = Object.fromEntries(Object.entries(shotDefaults).map(([id, shot]) => [id, sheet.object(`Shot · ${id}`, {
      position: vector(shot.position),
      lookAt: vector(shot.lookAt),
      fov: types.number(shot.fov, { range: [20, 90] }),
      hold: types.number(shot.hold, { range: [0, 6] })
    })]));
    return {
      shots,
      notes: Object.fromEntries(Object.entries(shotDefaults).map(([id, shot]) => [id, shot.note])),
      showEditor(show) {
        if (show) { studio.ui.restore(); studio.setSelection([shots.core]); } else studio.ui.hide();
      }
    };
  })();
  return loading;
}
