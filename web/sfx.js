/**
 * Zero-asset Web Audio API pseudo-haptic micro-SFX synthesizer
 * for Halftone Sculpt Studio.
 * Lazy-initializes AudioContext on first user gesture.
 */

const STORAGE_KEY = "halftone_sculpt_sfx_v1";

let sfxEnabled = true;
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "0" || saved === "false") sfxEnabled = false;
} catch (_err) {
  // Ignore storage errors
}

let audioCtx = null;
let noiseBuffer = null;
let lastTickMs = 0;

function ensureContext() {
  if (!sfxEnabled) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.012));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }
  noiseBuffer = buf;
  return buf;
}

function vibrateMicro(ms = 5) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
    }
  } catch (_err) {
    // Safe no-op on desktop / unsupported browsers
  }
}

export function isSfxEnabled() {
  return sfxEnabled;
}

export function setSfxEnabled(enabled) {
  sfxEnabled = Boolean(enabled);
  try {
    localStorage.setItem(STORAGE_KEY, sfxEnabled ? "1" : "0");
  } catch (_err) {
    // Ignore storage errors
  }
  return sfxEnabled;
}

export function toggleSfx() {
  const next = setSfxEnabled(!sfxEnabled);
  if (next) playClick();
  return next;
}

/**
 * 6-10 ms bandpass-filtered micro-switch click.
 */
export function playClick() {
  if (!sfxEnabled) return;
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(920, now);
  filter.Q.setValueAtTime(2.2, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.045, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.009);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start(now);
  src.stop(now + 0.01);
  vibrateMicro(5);
}

/**
 * 4-6 ms precision ratchet tick for range sliders.
 * Strictly throttled to at most once every 35 ms.
 * Pitch scales smoothly from 600 Hz to 1050 Hz with normVal (0..1).
 */
export function playTick(normVal = 0.5) {
  if (!sfxEnabled) return;
  const nowPerf = performance.now();
  if (nowPerf - lastTickMs < 35) return;
  lastTickMs = nowPerf;

  const ctx = ensureContext();
  if (!ctx) return;

  const clamped = Math.max(0, Math.min(1, Number.isFinite(normVal) ? normVal : 0.5));
  const freq = 600 + clamped * 450;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.03, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.0055);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 0.006);
  vibrateMicro(5);
}

/**
 * Soft low-frequency double short tone for newly entered error/danger states.
 */
export function playWarn() {
  if (!sfxEnabled) return;
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const pulses = [
    { offset: 0, freq: 280 },
    { offset: 0.075, freq: 220 },
  ];

  for (const p of pulses) {
    const t0 = now + p.offset;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(p.freq, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.038, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.052);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t0);
    osc.stop(t0 + 0.056);
  }
}
