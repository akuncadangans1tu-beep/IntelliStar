/**
 * music.js — small generative "smooth jazz" backing track.
 *
 * The upstream IntelliStar emulator shipped with large WAV files. To keep this
 * repository light, the background music and the opening jingle are synthesized
 * with the Web Audio API instead. Nothing is downloaded and no sample is
 * required.
 */

const BPM = 86;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;

// Four-bar ii–V–I flavoured progression in F major.
const PROGRESSION = [
  { root: 41, chord: [53, 57, 60, 64, 67] }, // Fmaj9
  { root: 40, chord: [52, 55, 59, 62, 66] }, // Em9
  { root: 38, chord: [50, 53, 57, 60, 64] }, // Dm9
  { root: 43, chord: [55, 59, 65, 69, 72] }, // G13
];

const midiToFreq = (midi) => 440 * 2 ** ((midi - 69) / 12);

export class Music {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.enabled = false;
    this.playing = false;
    this.timer = null;
    this.nextBarTime = 0;
    this.bar = 0;
  }

  /** Create/resume the AudioContext inside a user gesture. */
  async arm() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
      this.noise = this.makeNoise();
    }
    if (this.ctx.state === 'suspended') {
      try {
        // Some browsers leave resume() pending until a user gesture; never let
        // that block the forecast from loading.
        await Promise.race([
          this.ctx.resume(),
          new Promise((resolve) => setTimeout(resolve, 700)),
        ]);
      } catch {
        /* audio is optional */
      }
    }
    return this.ctx.state === 'running';
  }

  makeNoise() {
    const length = Math.floor(this.ctx.sampleRate * 0.25);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    return buffer;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (this.enabled) this.start();
    else this.stop();
  }

  start() {
    if (!this.ctx || !this.enabled || this.playing) return;
    this.playing = true;
    this.bar = 0;
    this.nextBarTime = this.ctx.currentTime + 0.15;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(0.2, this.ctx.currentTime, 0.8);
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 200);
  }

  /** Lower the music while the narrator speaks (broadcast-style ducking). */
  duck(on) {
    if (!this.ctx || !this.master || !this.playing) return;
    const level = on ? 0.05 : 0.2;
    try {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(level, this.ctx.currentTime, 0.2);
    } catch {
      /* audio graph may be closing */
    }
  }

  stop() {
    this.playing = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.4);
    }
  }

  schedule() {
    if (!this.ctx || !this.playing) return;
    const horizon = this.ctx.currentTime + 0.35;
    let guard = 0;
    while (this.nextBarTime < horizon && guard < 8) {
      this.playBar(this.bar, this.nextBarTime);
      this.nextBarTime += BAR;
      this.bar += 1;
      guard += 1;
    }
  }

  voice({ freq, start, duration, type = 'sine', gain = 0.05, attack = 0.02, release = 0.25, detune = 0, filter = 0 }) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;

    let node = osc;
    if (filter) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = filter;
      lp.Q.value = 0.6;
      osc.connect(lp);
      node = lp;
    }

    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), start + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration + release);
    node.connect(amp);
    amp.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + release + 0.05);
  }

  noiseHit(start, gain = 0.03, frequency = 7000) {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = frequency;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
    src.connect(hp);
    hp.connect(amp);
    amp.connect(this.master);
    src.start(start);
    src.stop(start + 0.12);
  }

  playBar(index, time) {
    const step = PROGRESSION[index % PROGRESSION.length];

    // Warm pad chord.
    for (const note of step.chord) {
      const freq = midiToFreq(note);
      this.voice({
        freq, start: time, duration: BAR * 0.92, type: 'triangle',
        gain: 0.018, attack: 0.7, release: 1.4, detune: -4, filter: 1500,
      });
      this.voice({
        freq: freq * 1.003, start: time, duration: BAR * 0.92, type: 'sine',
        gain: 0.012, attack: 0.9, release: 1.5, detune: 4, filter: 1800,
      });
    }

    // Walking-ish bass on beats 1 and 3.
    this.voice({
      freq: midiToFreq(step.root), start: time, duration: BEAT * 1.5,
      type: 'sine', gain: 0.1, attack: 0.02, release: 0.3,
    });
    this.voice({
      freq: midiToFreq(step.root + 7), start: time + BEAT * 2, duration: BEAT * 1.4,
      type: 'sine', gain: 0.08, attack: 0.02, release: 0.3,
    });

    // Swung ride cymbal on every eighth note.
    for (let beat = 0; beat < 4; beat += 1) {
      const swing = beat % 2 === 1 ? 0.035 : 0;
      this.noiseHit(time + beat * BEAT + swing, 0.016, 7500);
      this.noiseHit(time + (beat + 0.5) * BEAT + swing, 0.009, 9000);
    }

    // Sparse electric-piano melody.
    const melodyOffsets = [1.5, 2.5, 3.5];
    for (let i = 0; i < melodyOffsets.length; i += 1) {
      if (Math.random() < 0.42) continue;
      const note = step.chord[(i + index) % step.chord.length] + 12;
      this.voice({
        freq: midiToFreq(note),
        start: time + melodyOffsets[i] * BEAT,
        duration: BEAT * 0.55,
        type: 'triangle',
        gain: 0.028,
        attack: 0.01,
        release: 0.6,
        filter: 2600,
      });
    }
  }

  jingle() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.05;
    const notes = [72, 76, 79, 84];
    notes.forEach((note, i) => {
      this.voice({
        freq: midiToFreq(note),
        start: t0 + i * 0.14,
        duration: 0.35,
        type: 'sine',
        gain: 0.07,
        attack: 0.01,
        release: 0.9,
      });
      this.voice({
        freq: midiToFreq(note + 12),
        start: t0 + i * 0.14,
        duration: 0.2,
        type: 'triangle',
        gain: 0.02,
        attack: 0.01,
        release: 0.6,
      });
    });
    // Soft closing chord.
    [65, 69, 72, 76].forEach((note) => {
      this.voice({
        freq: midiToFreq(note),
        start: t0 + 0.62,
        duration: 0.9,
        type: 'sine',
        gain: 0.05,
        attack: 0.08,
        release: 1.2,
        detune: 3,
      });
    });
  }
}
