"use client";
/* Violet's voice: barks and whimpers synthesized live with the Web Audio API (no audio files to ship).
   The browser only allows sound after a user gesture, so the first tap on the husky unlocks it. */

let ctx: AudioContext | null = null;
let on = true;

export function soundOn() { return on; }
export function loadSound() { try { on = localStorage.getItem("violet-sound") !== "0"; } catch { /* storage blocked */ } }
export function setSound(v: boolean) { on = v; try { localStorage.setItem("violet-sound", v ? "1" : "0"); } catch { /* ignore */ } }

function audio(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

// Soft clipping curve gives the throaty, growly edge of a real bark.
function drive(): Float32Array<ArrayBuffer> {
  const n = 1024, k = 40, curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) { const x = (i * 2) / n - 1; curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
  return curve;
}

function noise(c: AudioContext, dur: number): AudioBuffer {
  const b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function voice(c: AudioContext, t0: number, f0: number, f1: number, dur: number, vol: number, formant: number, wave: OscillatorType) {
  const o = c.createOscillator();
  o.type = wave;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  const shaper = c.createWaveShaper(); shaper.curve = drive();
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = formant; bp.Q.value = 1.4;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(shaper); shaper.connect(bp); bp.connect(g); g.connect(c.destination);
  o.start(t0); o.stop(t0 + dur + 0.03);

  // The breathy "bite" at the start of each bark.
  const n = c.createBufferSource(); n.buffer = noise(c, 0.06);
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1600;
  const ng = c.createGain();
  ng.gain.setValueAtTime(vol * 0.55, t0);
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  n.connect(hp); hp.connect(ng); ng.connect(c.destination);
  n.start(t0); n.stop(t0 + 0.07);
}

export function bark(kind: "woof" | "yip" | "whimper" = "woof") {
  if (!on) return;
  const c = audio(); if (!c) return;
  const t = c.currentTime + 0.01;
  if (kind === "woof") {                     // two deep barks, falling pitch
    voice(c, t, 420, 150, 0.20, 0.55, 900, "sawtooth");
    voice(c, t + 0.27, 390, 130, 0.18, 0.45, 800, "sawtooth");
  } else if (kind === "yip") {               // quick excited yip
    voice(c, t, 900, 1500, 0.12, 0.30, 1800, "sawtooth");
  } else {                                   // soft whimper for errors
    voice(c, t, 320, 220, 0.55, 0.14, 700, "triangle");
  }
}
