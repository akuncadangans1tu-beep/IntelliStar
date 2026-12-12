/**
 * music.js — small generative "smooth jazz" backing track, or the listener's own.
 *
 * The upstream IntelliStar emulator shipped with large WAV files. To keep this
 * repository light, the background music and the opening jingle are synthesized
 * with the Web Audio API instead. Nothing is downloaded and no sample is
 * required.
 *
 * A listener who would rather hear their own track hands one in with
 * `setTrack(url)`: the same `<audio>` element is routed through the same master
 * gain node, so the broadcast's voice-over ducking applies to it unchanged, and
 * the synthesized bars stay quiet while it plays. The jingle is still the
 * emulator's own — that is part of the show, not the soundtrack.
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

/** Level of the generated bars, and of a track the listener supplied. */
const SYNTH_LEVEL = 0.2;
const TRACK_LEVEL = 0.5;
/** What the level drops to while the narrator is speaking. */
const DUCK_RATIO = 0.26;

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
    /** Object URL of the listener's track, or null for the generated music. */
    this.trackUrl = null;
    this.audio = null;
    this.trackNode = null;
    this.ducked = false;
    /** Set while a blocked autoplay is waiting for the next gesture. */
    this.retryArmed = false;
    /** Called when the browser refuses to start the track. */
    this.onBlocked = null;
  }

  /** The level the current source should sit at. */
  get level() {
    return this.trackUrl ? TRACK_LEVEL : SYNTH_LEVEL;
  }

  /**
   * Use this audio file instead of the generated bars (null = back to ours).
   *
   * Safe to call before `arm()`: the element is created with the context.
   */
  setTrack(url) {
    const next = url || null;
    if (this.trackUrl === next) return;
    this.trackUrl = next;
    // Switching sources must also switch *off* the old one. The generated bars
    // are scheduled by an interval: leaving it running played our music and the
    // listener's file at the same time, which is exactly what they reported.
    this.stopSynth();
    if (!this.audio) return;
    try {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    } catch {
      /* element may be mid-play in another tab */
    }
    if (next) {
      this.audio.src = next;
      this.audio.loop = true;
      // A track that arrives mid-show starts now rather than at the next one.
      if (this.playing && this.enabled) {
        this.audio.currentTime = 0;
        this.playTrack();
        this.applyLevel(this.ducked);
      }
    } else if (this.playing && this.enabled) {
      // Back to the generated bars: start() refuses to run while `playing`.
      this.playing = false;
      this.start();
    }
  }

  /** Kill the bar scheduler. Notes already scheduled ring out (a bar at most). */
  stopSynth() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.bar = 0;
    this.nextBarTime = 0;
  }

  /**
   * `play()` with the refusal handled rather than swallowed.
   *
   * A blocked autoplay looks exactly like "there is no music": the element is
   * there, the file is fine, nothing comes out. Say so and try again on the
   * next gesture instead of failing silently.
   */
  playTrack() {
    const audio = this.audio;
    if (!audio) return;
    let attempt = null;
    try {
      attempt = audio.play();
    } catch {
      attempt = null;
    }
    if (!attempt || typeof attempt.then !== 'function') return;
    attempt.catch(() => {
      this.playing = false;
      this.armPlaybackRetry();
      if (typeof this.onBlocked === 'function') this.onBlocked();
    });
  }

  /** One more try at the first tap or key press, then stop listening. */
  armPlaybackRetry() {
    if (this.retryArmed || typeof window === 'undefined') return;
    this.retryArmed = true;
    const retry = () => {
      window.removeEventListener('pointerdown', retry, true);
      window.removeEventListener('keydown', retry, true);
      this.retryArmed = false;
      if (this.enabled && this.trackUrl && !this.playing) {
        this.playing = true;
        this.playTrack();
        this.applyLevel(false);
      }
    };
    window.addEventListener('pointerdown', retry, true);
    window.addEventListener('keydown', retry, true);
  }

  ensureAudio() {
    if (this.audio || typeof Audio === 'undefined') return this.audio;
    this.audio = new Audio();
    this.audio.loop = true;
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    if (this.trackUrl) this.audio.src = this.trackUrl;
    if (this.ctx && this.master) {
      try {
        // Through the master gain, so ducking and stop() work the same way for
        // a real file as for the generated bars.
        this.trackNode = this.ctx.createMediaElementSource(this.audio);
        this.trackNode.connect(this.master);
      } catch {
        // Already connected once, or the element was captured by another graph:
        // fall back to the element's own volume.
        this.trackNode = null;
      }
    }
    return this.audio;
  }

  /** Master gain when the graph exists, the element's volume when it does not. */
  applyLevel(ducked = this.ducked) {
    this.ducked = Boolean(ducked);
    const level = this.level * (this.ducked ? DUCK_RATIO : 1);
    const routed = this.ctx && this.master && (!this.trackUrl || this.trackNode);
    if (routed) {
      try {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(level, this.ctx.currentTime, 0.2);
      } catch {
        /* graph may be closing */
      }
      return;
    }
    if (this.audio) {
      try {
        this.audio.volume = Math.min(1, level * 2);
      } catch {
        /* no volume support */
      }
    }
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
    this.ensureAudio();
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
    if (!this.enabled || this.playing) return;
    // Whatever was playing before, exactly one source may run now.
    this.stopSynth();
    if (!this.ctx) {
      // No Web Audio (or arm() failed): a supplied track can still play, just
      // without the shared gain stage.
      this.ensureAudio();
      if (!this.trackUrl || !this.audio) return;
      this.playing = true;
      this.applyLevel(false);
      this.playTrack();
      return;
    }
    this.playing = true;
    this.bar = 0;
    this.nextBarTime = this.ctx.currentTime + 0.15;
    this.applyLevel(false);
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        /* the next gesture resumes it */
      });
    }
    if (this.trackUrl) {
      const audio = this.ensureAudio();
      if (audio) {
        audio.currentTime = 0;
        this.playTrack();
      }
      return;
    }
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 200);
  }

  /** Lower the music while the narrator speaks (broadcast-style ducking). */
  duck(on) {
    if (!this.playing) return;
    this.applyLevel(on);
  }

  stop() {
    this.playing = false;
    this.ducked = false;
    this.stopSynth();
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.currentTime = 0;
        this.audio.volume = 1;
      } catch {
        /* element may be gone */
      }
    }
    if (this.master && this.ctx) {
      try {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.4);
      } catch {
        /* graph may be closing */
      }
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
