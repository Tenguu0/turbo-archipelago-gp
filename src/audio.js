// Turbo Archipelago GP audio: WebAudio music sequencer + engine + synth SFX,
// CC0 one-shots and Piper commentary voice files. Music ducks under voice.
import { VOICE } from './data.js';

let ctx = null, master, musicGain, sfxGain, engineOsc, engineGain, engineFilter;
let muted = false, voiceOn = true, mood = 0, racing = false;
let step = 0, nextNote = 0, timer = null, lastVoiceAt = -99, voiceEl = null;

const CHORDS = [
  // island major / sunset minor / neon synthwave (semitone roots + chord tones)
  { root: 45, prog: [[0, 4, 7, 12], [5, 9, 12, 16], [7, 11, 14, 19], [9, 12, 16, 21]] },
  { root: 43, prog: [[0, 3, 7, 12], [8, 12, 15, 19], [3, 7, 10, 15], [10, 14, 17, 22]] },
  { root: 41, prog: [[0, 3, 7, 12], [0, 3, 7, 12], [8, 12, 15, 19], [10, 14, 17, 21]] },
];
const f = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export function audioInit() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.5; musicGain.connect(master);
  sfxGain = ctx.createGain(); sfxGain.gain.value = 0.8; sfxGain.connect(master);
  engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
  engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(master);
  engineOsc.start();
  nextNote = ctx.currentTime + 0.1;
  timer = setInterval(schedule, 90);
}
function tone(midi, t, dur, type, vol, dest) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = f(midi);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(dest || musicGain);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(t, dur, vol, freq, type) {
  const len = Math.max(1, (ctx.sampleRate * dur) | 0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const flt = ctx.createBiquadFilter(); flt.type = type || 'highpass'; flt.frequency.value = freq || 6000;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(flt).connect(g).connect(sfxGain);
  src.start(t);
}
function schedule() {
  if (!ctx) return;
  const bpm = racing ? 132 : 112;
  const spb = 60 / bpm / 2; // eighth notes
  while (nextNote < ctx.currentTime + 0.24) {
    const bar = (step >> 3) % 4, s8 = step % 8;
    const { root, prog } = CHORDS[mood];
    const chord = prog[bar];
    if (s8 % 2 === 0) tone(root - 12 + chord[0], nextNote, spb * 1.8, 'triangle', 0.30);
    if (s8 === 4) tone(root - 5 + chord[0], nextNote, spb * 1.4, 'triangle', 0.18);
    const arp = [0, 1, 2, 3, 2, 3, 1, 2][s8];
    tone(root + 12 + chord[arp], nextNote, spb * 0.95, mood === 2 ? 'square' : 'triangle', mood === 2 ? 0.055 : 0.11);
    if (s8 % 2 === 1) noise(nextNote, 0.04, 0.05, 8000);
    if (s8 === 0 || s8 === 4) noise(nextNote, 0.09, 0.10, 160, 'lowpass');
    step++; nextNote += spb;
  }
}
export function setMood(m, isRacing) { mood = m; racing = !!isRacing; }
export function engine(speedRatio, on) {
  if (!ctx) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(52 + speedRatio * 165, t, 0.06);
  engineFilter.frequency.setTargetAtTime(380 + speedRatio * 1500, t, 0.08);
  engineGain.gain.setTargetAtTime(on && !muted ? 0.045 + speedRatio * 0.05 : 0, t, 0.09);
}
export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.9;
  if (voiceEl && m) voiceEl.pause();
  return muted;
}
export function isMuted() { return muted; }
export function setVoiceOn(v) { voiceOn = v; if (!v && voiceEl) voiceEl.pause(); return voiceOn; }
export function isVoiceOn() { return voiceOn; }

// --- synth SFX (own tiny ZzFX-style voices) ---
export function sfx(name) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const blip = (m0, m1, dur, type, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f(m0), t);
    o.frequency.exponentialRampToValueAtTime(f(m1), t + dur);
    g.gain.setValueAtTime(vol || 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(sfxGain); o.start(t); o.stop(t + dur + 0.02);
  };
  switch (name) {
    case 'click': blip(88, 92, 0.07, 'square', 0.07); break;
    case 'coin': blip(95, 107, 0.16, 'square', 0.10); break;
    case 'item': blip(76, 88, 0.14, 'triangle', 0.14); break;
    case 'roulette': blip(84 + Math.random() * 8, 90, 0.05, 'square', 0.06); break;
    case 'beep': blip(69, 69, 0.22, 'square', 0.14); break;
    case 'go': blip(81, 93, 0.5, 'square', 0.16); break;
    case 'boost': noise(t, 0.55, 0.20, 900, 'bandpass'); blip(57, 81, 0.5, 'sawtooth', 0.07); break;
    case 'pad': blip(69, 93, 0.3, 'triangle', 0.15); break;
    case 'drift': noise(t, 0.4, 0.10, 1400, 'bandpass'); break;
    case 'turbo': blip(64, 95, 0.38, 'sawtooth', 0.11); noise(t, 0.4, 0.12, 1100, 'bandpass'); break;
    case 'bump': noise(t, 0.16, 0.22, 240, 'lowpass'); blip(45, 36, 0.18, 'triangle', 0.16); break;
    case 'spin': blip(88, 52, 0.7, 'square', 0.12); break;
    case 'shield': blip(76, 100, 0.35, 'sine', 0.16); break;
    case 'peel': blip(70, 58, 0.22, 'triangle', 0.13); break;
    case 'star': [88, 93, 100, 105].forEach((m, i) => setTimeout(() => sfx('coin'), i * 80)); break;
    case 'lap': blip(81, 88, 0.3, 'square', 0.12); break;
    case 'fanfare': [69, 76, 81, 88, 93].forEach((m, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f(m);
      g.gain.setValueAtTime(0.16, t + i * 0.13);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.13 + 0.5);
      o.connect(g).connect(sfxGain); o.start(t + i * 0.13); o.stop(t + i * 0.13 + 0.55);
    }); break;
  }
}
const oggCache = {};
export function ogg(name, vol) {
  if (muted) return;
  try {
    if (!oggCache[name]) { oggCache[name] = new Audio('assets/' + name + '.ogg'); oggCache[name].preload = 'auto'; }
    const el = oggCache[name].cloneNode();
    el.volume = vol == null ? 0.7 : vol;
    el.play().catch(() => {});
  } catch (e) { /* audio is best-effort */ }
}
// Returns subtitle text, or null when cooling down / voice off.
export function commentary(key, force) {
  const entry = VOICE[key];
  if (!entry) return null;
  const now = performance.now() / 1000;
  if (!force && now - lastVoiceAt < 5.5) return null;
  lastVoiceAt = now;
  const [file, text] = Array.isArray(entry[0]) ? entry[(Math.random() * entry.length) | 0] : entry;
  if (voiceOn && !muted) {
    try {
      if (voiceEl) voiceEl.pause();
      voiceEl = new Audio('assets/voice/' + file + '.ogg');
      voiceEl.volume = 1;
      if (musicGain && ctx) {
        musicGain.gain.setTargetAtTime(0.16, ctx.currentTime, 0.08);
        voiceEl.onended = () => musicGain.gain.setTargetAtTime(0.5, ctx.currentTime, 0.25);
      }
      voiceEl.play().catch(() => {});
    } catch (e) { /* best effort */ }
  }
  return text;
}
