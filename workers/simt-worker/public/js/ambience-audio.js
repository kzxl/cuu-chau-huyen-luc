/** Pure Web Audio API procedural ink-wash soundscape (no external audio files).
 * Safe no-op in Node/headless environments where AudioContext is unavailable.
 */

const PENTATONIC_HZ = Object.freeze([293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25]);

const SEASON_TUNING = Object.freeze({
  spring: { cutoff: 540, noiseGain: 0.018, intervalMs: 5200 },
  summer: { cutoff: 420, noiseGain: 0.022, intervalMs: 4600 },
  autumn: { cutoff: 360, noiseGain: 0.016, intervalMs: 6000 },
  winter: { cutoff: 260, noiseGain: 0.014, intervalMs: 7000 },
});

function createNoiseBuffer(ctx, seconds = 2) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    // Soft pink/brownish noise for gentle breeze & rain feel
    data[i] = (last + 0.03 * white) / 1.03;
    last = data[i];
  }
  return buffer;
}

export function createAmbienceController() {
  let ctx = null;
  let master = null;
  let filter = null;
  let noiseGain = null;
  let noiseSrc = null;
  let timer = null;
  let enabled = false;
  let seasonKey = 'spring';

  function ensureGraph() {
    if (ctx) return true;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof AudioCtx !== 'function') return false;
    try {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = SEASON_TUNING[seasonKey]?.cutoff ?? 480;

      noiseGain = ctx.createGain();
      noiseGain.gain.value = SEASON_TUNING[seasonKey]?.noiseGain ?? 0.016;

      noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = createNoiseBuffer(ctx, 2.5);
      noiseSrc.loop = true;
      noiseSrc.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(master);
      noiseSrc.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function pluckNote(freq, volume = 0.035, duration = 1.6, delay = 0) {
    if (!ctx || !master) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    sub.frequency.setValueAtTime(freq * 2, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    sub.connect(gain);
    gain.connect(master);
    osc.start(now);
    sub.start(now);
    osc.stop(now + duration + 0.05);
    sub.stop(now + duration + 0.05);
  }

  function scheduleNextPluck() {
    if (!enabled) return;
    const tune = SEASON_TUNING[seasonKey] ?? SEASON_TUNING.spring;
    const jitter = Math.floor(Math.random() * 2200);
    timer = globalThis.setTimeout(() => {
      if (!enabled) return;
      const freq = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)];
      pluckNote(freq, 0.028, 2.1);
      scheduleNextPluck();
    }, tune.intervalMs + jitter);
  }

  function setSeason(nextSeason) {
    if (nextSeason && SEASON_TUNING[nextSeason]) seasonKey = nextSeason;
    if (!ctx || !filter || !noiseGain) return;
    const tune = SEASON_TUNING[seasonKey];
    const now = ctx.currentTime;
    filter.frequency.setTargetAtTime(tune.cutoff, now, 0.4);
    noiseGain.gain.setTargetAtTime(tune.noiseGain, now, 0.4);
  }

  function setEnabled(nextEnabled, nextSeason = null) {
    if (nextSeason) seasonKey = SEASON_TUNING[nextSeason] ? nextSeason : seasonKey;
    enabled = Boolean(nextEnabled);
    if (!enabled) {
      stop();
      return;
    }
    if (!ensureGraph()) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { /* wait for next user gesture */ });
    }
    setSeason(seasonKey);
    master.gain.setTargetAtTime(0.85, ctx.currentTime, 0.35);
    if (!timer) scheduleNextPluck();
  }

  function playChime(kind = 'seal') {
    if (!enabled || !ensureGraph()) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (kind === 'breakthrough') {
      pluckNote(146.83, 0.075, 3.2, 0);
      pluckNote(293.66, 0.045, 2.6, 0.04);
      pluckNote(440.0, 0.03, 2.0, 0.08);
    } else if (kind === 'tea') {
      pluckNote(440.0, 0.032, 1.3, 0);
      pluckNote(493.88, 0.028, 1.3, 0.14);
      pluckNote(587.33, 0.03, 1.6, 0.28);
    } else {
      pluckNote(369.99, 0.04, 1.0, 0);
      pluckNote(587.33, 0.025, 1.4, 0.07);
    }
  }

  function stop() {
    enabled = false;
    if (timer) {
      globalThis.clearTimeout(timer);
      timer = null;
    }
    if (ctx && master) {
      master.gain.setTargetAtTime(0.0, ctx.currentTime, 0.2);
    }
  }

  return { setEnabled, setSeason, playChime, stop };
}
