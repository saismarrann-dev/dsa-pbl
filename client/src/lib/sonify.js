import { useEffect, useRef, useState } from 'react';

/* Sonification of the engine trace: each process owns a note of a pentatonic scale and sounds while
   it holds the CPU. Round Robin becomes a fast arpeggio, FCFS a long held note, context switches
   click, I/O blocks thud, wake-ups blip, and exits resolve as a chord. */
const scale = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6'];
let voices = null;
let Tone = null;

async function ensureVoices() {
  if (voices) return voices;
  Tone = await import('tone');
  await Tone.start();
  const reverb = new Tone.Reverb({ decay: 2.4, wet: 0.28 }).toDestination();
  const lead = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'triangle' }, envelope: { attack: 0.004, decay: 0.18, sustain: 0.08, release: 0.5 }
  }).connect(reverb);
  lead.volume.value = -11;
  const click = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.001, decay: 0.045, sustain: 0 } }).toDestination();
  click.volume.value = -24;
  const thud = new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 4 }).connect(reverb);
  thud.volume.value = -16;
  voices = { lead, click, thud };
  return voices;
}

const noteFor = order => scale[order % scale.length];

export function useSonification(snap, index) {
  const [enabled, setEnabled] = useState(false);
  const previous = useRef(index);

  useEffect(() => {
    const from = previous.current;
    previous.current = index;
    /* Only sound single forward steps: scrubbing or jumping should not unleash a burst of notes. */
    if (!enabled || !voices || index !== from + 1) return;
    const { lead, click, thud } = voices;
    const now = Tone.now();
    const byPid = new Map(snap.bodies.map(b => [b.pid, b]));
    if (snap.step.ran) lead.triggerAttackRelease(noteFor(byPid.get(snap.step.ran)?.order ?? 0), '16n', now);
    if (snap.step.loading) click.triggerAttackRelease('32n', now);
    for (const event of snap.events) {
      const body = byPid.get(event.pid);
      if (event.kind === 'SWITCH') click.triggerAttackRelease('32n', now + 0.01);
      if (event.kind === 'BLOCK') thud.triggerAttackRelease('C2', '8n', now + 0.05);
      if (event.kind === 'WAKE' && body) lead.triggerAttackRelease(Tone.Frequency(noteFor(body.order)).transpose(12).toNote(), '32n', now + 0.08);
      if (event.kind === 'COMPLETE' && body) {
        const root = Tone.Frequency(noteFor(body.order));
        lead.triggerAttackRelease([root.toNote(), root.transpose(4).toNote(), root.transpose(7).toNote()], '4n', now + 0.1);
      }
    }
  }, [index, enabled, snap]);

  async function toggle() {
    if (enabled) { setEnabled(false); return; }
    await ensureVoices();
    setEnabled(true);
  }

  return { enabled, toggle };
}
