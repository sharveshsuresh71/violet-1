"use client";
/* Violet's voice: barks, yips, whimpers, pants and a play sequence, synthesized live with the Web Audio API.
   No audio files to ship. Each bark is two detuned voices with vibrato, a throaty formant body, a breathy
   onset, and a short room reverb, which is what makes it sound like a real dog rather than a beep.
   The browser only allows sound after a user gesture, so the first tap on the husky unlocks it. */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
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

/* Output bus: dry signal plus a short, quiet room reverb. Built once. */
function out(c: AudioContext): AudioNode {
  if (master) return master;
  master = c.createGain();
  master.gain.value = 0.9;
  master.connect(c.destination);
  const len = Math.floor(c.sampleRate * 0.32);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  const conv = c.createConvolver(); conv.buffer = ir;
  const wet = c.createGain(); wet.gain.value = 0.16;
  conv.connect(wet); wet.connect(master);
  master.connect(conv);
  return master;
}

/* Soft clipping gives the growl at the edge of a bark. */
function drive(): Float32Array<ArrayBuffer> {
  const n = 1024, k = 30, curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) { const x = (i * 2) / n - 1; curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
  return curve;
}

function noiseBuf(c: AudioContext, dur: number): AudioBuffer {
  const b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/* One vocal bark: pitch glides f0 -> f1, vibrato, two detuned sawtooths, formant body, breathy onset. */
function barkVoice(c: AudioContext, t0: number, f0: number, f1: number, dur: number, vol: number, formants: number[]) {
  const dest = out(c);

  const vib = c.createOscillator(); vib.frequency.value = 5.5;
  const vibDepth = c.createGain(); vibDepth.gain.value = f0 * 0.035;
  vib.connect(vibDepth); vib.start(t0); vib.stop(t0 + dur + 0.05);

  const shaper = c.createWaveShaper(); shaper.curve = drive();
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3400; lp.Q.value = 0.7;
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  env.gain.exponentialRampToValueAtTime(vol * 0.6, t0 + dur * 0.35);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  shaper.connect(lp); lp.connect(env); env.connect(dest);

  // Two slightly detuned voices make the bark thick, not thin.
  for (const det of [-9, 9]) {
    const o = c.createOscillator(); o.type = "sawtooth"; o.detune.value = det;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    vibDepth.connect(o.frequency);
    const bank = c.createGain(); bank.gain.value = 0.5;
    o.connect(bank);
    for (const ff of formants) {
      const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = ff; bp.Q.value = 3.2;
      const g = c.createGain(); g.gain.value = ff === formants[0] ? 1 : 0.6;
      bank.connect(bp); bp.connect(g); g.connect(shaper);
    }
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  // Breathy onset: a short burst of filtered noise on the attack.
  const n = c.createBufferSource(); n.buffer = noiseBuf(c, 0.07);
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1500;
  const ng = c.createGain();
  ng.gain.setValueAtTime(vol * 0.5, t0);
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  n.connect(hp); hp.connect(ng); ng.connect(dest);
  n.start(t0); n.stop(t0 + 0.07);
}

/* Panting: soft, quick breath bursts. */
function pant(c: AudioContext, t0: number, count: number, gap: number, vol: number) {
  const dest = out(c);
  for (let i = 0; i < count; i++) {
    const t = t0 + i * gap;
    const n = c.createBufferSource(); n.buffer = noiseBuf(c, 0.12);
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1800; bp.Q.value = 0.9;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    n.connect(bp); bp.connect(g); g.connect(dest);
    n.start(t); n.stop(t + 0.13);
  }
}

let dogAudio: HTMLAudioElement | null = null;
// Barks are off: they were irritating. Set to true to bring them back.
const BARKS_ON = false;
export function bark(kind: "woof" | "yip" | "whimper" | "play" = "woof") {
  if (!on || !BARKS_ON) return;
  if (kind === "woof") {
    try {
      dogAudio ??= new Audio("/sounds/dog-bark.mp3");
      dogAudio.currentTime = 0;
      void dogAudio.play().catch(() => synthBark(kind));
      return;
    } catch { /* fall back to the synthesized bark */ }
  }
  synthBark(kind);
}

function synthBark(kind: "woof" | "yip" | "whimper" | "play") {
  if (!on) return;
  const c = audio(); if (!c) return;
  const t = c.currentTime + 0.02;
  if (kind === "woof") {                       // two deep barks with a falling pitch, a real "woof woof"
    barkVoice(c, t, 360, 120, 0.22, 0.55, [650, 1150]);
    barkVoice(c, t + 0.30, 340, 110, 0.20, 0.48, [600, 1050]);
  } else if (kind === "yip") {                 // quick, excited yip
    barkVoice(c, t, 820, 1350, 0.13, 0.36, [1500, 2300]);
  } else if (kind === "play") {                // playful: three rising yips, then a bark and a pant
    barkVoice(c, t, 760, 1200, 0.11, 0.32, [1500, 2300]);
    barkVoice(c, t + 0.18, 820, 1300, 0.11, 0.32, [1500, 2300]);
    barkVoice(c, t + 0.36, 880, 1400, 0.11, 0.34, [1500, 2300]);
    barkVoice(c, t + 0.62, 360, 130, 0.20, 0.5, [650, 1150]);
    pant(c, t + 0.9, 4, 0.2, 0.12);
  } else {                                     // soft, sad whimper
    barkVoice(c, t, 340, 230, 0.55, 0.13, [700, 1100]);
  }
}
