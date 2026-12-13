// Lantern Tide sound: every noise is synthesised with WebAudio at the
// moment it is needed. No files, no network, nothing to load. The context
// is created lazily on the first user gesture, as browsers require, and
// every public function is safe to call before that (it just stays mute).

let ctx = null;
let master = null;
let muted = false;

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.45;
  // A gentle compressor keeps splash + fanfare stacks from clipping.
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 6;
  master.connect(comp).connect(ctx.destination);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.45;
  return muted;
}
export function isMuted() { return muted; }

// One shaped oscillator note: frequency glide, quick attack, soft tail.
function tone(freqA, freqB, seconds, type, volume, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqA, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), t0 + seconds);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.05);
}

// Filtered noise burst: splashes, whooshes, rain on the pier.
function noise(seconds, filterFreq, volume, delay = 0, sweepTo = null) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, t0);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + seconds);
  filter.Q.value = 0.8;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

function randCreak() { return 130 + Math.random() * 70; }

export const sfx = {
  castWhoosh() { noise(0.35, 900, 0.16, 0, 2400); },
  plop() { tone(420, 140, 0.16, 'sine', 0.22); noise(0.12, 700, 0.1); },
  nibble() { tone(880, 660, 0.07, 'sine', 0.06); },
  strike() { tone(1180, 1180, 0.09, 'square', 0.07); tone(1560, 1560, 0.14, 'square', 0.07, 0.08); },
  hookSet() { noise(0.18, 1600, 0.2, 0, 500); tone(300, 520, 0.12, 'triangle', 0.14); },
  splashBig() { noise(0.5, 500, 0.3, 0, 1600); noise(0.3, 1200, 0.15, 0.08); },
  reelTick() { tone(1900, 1700, 0.03, 'square', 0.025); },
  tensionWarn() { tone(220, 196, 0.12, 'sawtooth', 0.05); },
  rodCreak() { tone(randCreak(), 90, 0.22, 'sawtooth', 0.028); noise(0.14, 900, 0.03); },
  snap() { noise(0.08, 3000, 0.25); tone(900, 120, 0.3, 'sawtooth', 0.1, 0.02); },
  escape() { tone(520, 240, 0.35, 'triangle', 0.12); noise(0.25, 600, 0.12); },
  coin() { tone(1320, 1320, 0.08, 'square', 0.06); tone(1760, 1760, 0.16, 'square', 0.06, 0.07); },
  buy() { sfx.coin(); tone(880, 880, 0.1, 'triangle', 0.1, 0.14); },
  denied() { tone(180, 150, 0.18, 'square', 0.08); },
  fanfare(rare) {
    const base = rare ? [523, 659, 784, 1047, 1319] : [523, 659, 784];
    base.forEach((f, i) => tone(f, f, 0.34, 'triangle', 0.14, i * 0.11));
    if (rare) noise(0.6, 5000, 0.05, 0.2);
  },
  page() { noise(0.09, 2400, 0.06); },
  gull() { tone(1400, 900, 0.28, 'sine', 0.035); tone(1250, 820, 0.24, 'sine', 0.03, 0.32); },
};
