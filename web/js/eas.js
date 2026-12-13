/**
 * eas.js — the alert attention signal, synthesised.
 *
 * Real EAS bulletins open with the two-tone attention signal: 853 Hz and
 * 960 Hz sounded together in short bursts. This is that signal, generated with
 * the Web Audio API so it costs nothing to ship and cannot drift out of tune.
 *
 * It is deliberately *not* a full SAME encoder: the digital header is data, and
 * this project is an emulator for a fan audience, not a broadcast tool. What
 * airs is the tone, once per show, and only for a real warning — never for the
 * clearly labelled sample bulletin, whose whole point is to be obviously fake.
 */

/** The two tones, in hertz. */
export const ATTENTION_HZ = [853, 960];

/** One second on, one second off, by default. */
export const BURST_MS = 1000;
export const GAP_MS = 1000;

/**
 * Where each burst starts and how long it lasts, in milliseconds.
 * Kept free of side effects so the timing can be tested without a browser.
 */
export function burstSchedule(bursts = 2, burstMs = BURST_MS, gapMs = GAP_MS) {
  const plan = [];
  for (let i = 0; i < Math.max(0, bursts); i += 1) {
    plan.push({ start: i * (burstMs + gapMs), duration: Math.max(0, burstMs) });
  }
  return plan;
}

/** Total length of a signal, in milliseconds. */
export function signalDuration(bursts = 2, burstMs = BURST_MS, gapMs = GAP_MS) {
  const plan = burstSchedule(bursts, burstMs, gapMs);
  if (!plan.length) return 0;
  const last = plan[plan.length - 1];
  return last.start + last.duration;
}

/** Browsers that can make a sound, or null. */
function audioContextCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

export class AttentionSignal {
  /** @param {{AudioContext?: Function}} env injectable for tests */
  constructor(env = {}) {
    this.env = env;
    this.ctx = null;
    this.master = null;
    this.oscillators = [];
    this.timer = 0;
    this.playing = false;
  }

  /** True when this device can synthesise the signal at all. */
  get supported() {
    return Boolean(this.env.AudioContext || audioContextCtor());
  }

  context() {
    if (this.ctx) return this.ctx;
    const Ctor = this.env.AudioContext || audioContextCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  /**
   * Wake the audio context while a gesture is still in hand.
   *
   * Browsers only let a page make a sound if a context was created or resumed
   * during a gesture. The broadcast starts on a click, so that click is where
   * the context is opened — long before an alert page needs it. Without this,
   * a context created at alert time can be born suspended and the signal is
   * scheduled into a clock that never advances: silence, with no error.
   */
  unlock() {
    const ctx = this.context();
    if (!ctx) return Promise.resolve(false);
    if (ctx.state === 'running') return Promise.resolve(true);
    if (typeof ctx.resume !== 'function') return Promise.resolve(false);
    return ctx.resume().then(() => ctx.state === 'running', () => false);
  }

  /** True when the browser is holding audio back until a user gesture. */
  get blocked() {
    return this.ctx ? this.ctx.state !== 'running' : false;
  }

  /**
   * Sound the signal. Resolves true when it finished, false when the device
   * cannot play it — a browser that refuses audio is not an error worth
   * interrupting a broadcast for.
   */
  play({ bursts = 2, burstMs = BURST_MS, gapMs = GAP_MS, gain = 0.22 } = {}) {
    const ctx = this.context();
    if (!ctx) return Promise.resolve(false);
    // Resume *before* scheduling: `currentTime` is frozen while suspended, so a
    // signal scheduled into a stopped clock never reaches the speakers.
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        ctx.resume();
      } catch {
        /* handled below by reading the state back */
      }
    }
    this.stop();

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    const plan = burstSchedule(bursts, burstMs, gapMs);
    const start = ctx.currentTime + 0.06;
    for (const step of plan) {
      const from = start + step.start / 1000;
      const to = from + step.duration / 1000;
      // 20 ms of shaping at each end: a hard on/off clicks.
      master.gain.setValueAtTime(0, from);
      master.gain.linearRampToValueAtTime(gain, Math.min(from + 0.02, to));
      master.gain.setValueAtTime(gain, Math.max(to - 0.02, from));
      master.gain.linearRampToValueAtTime(0, to);
    }

    const total = signalDuration(bursts, burstMs, gapMs);
    const oscillators = ATTENTION_HZ.map((hz) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = hz;
      osc.connect(master);
      osc.start(start);
      osc.stop(start + total / 1000 + 0.1);
      return osc;
    });

    this.master = master;
    this.oscillators = oscillators;
    this.playing = true;

    return new Promise((resolve) => {
      this.timer = setTimeout(() => {
        this.playing = false;
        this.cleanup();
        resolve(true);
      }, total + 200);
    });
  }

  /** Silence it immediately, e.g. when the show is stopped. */
  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
    this.playing = false;
    this.cleanup();
  }

  cleanup() {
    for (const osc of this.oscillators) {
      try {
        osc.stop(0);
      } catch {
        /* already stopped */
      }
      try {
        osc.disconnect();
      } catch {
        /* already detached */
      }
    }
    this.oscillators = [];
    if (this.master) {
      try {
        this.master.disconnect();
      } catch {
        /* already detached */
      }
      this.master = null;
    }
  }
}
