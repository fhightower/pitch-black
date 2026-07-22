import { AUDIO_MAP } from './logic.js';

const SMOOTH = 0.03; // seconds; time constant for continuous parameter moves

/**
 * The whole sound of the game.
 *
 * The monster is one continuous voice:
 *
 *   osc1 + osc2 -> voiceGain -> tremGain -> panner -> master -> speakers
 *                                  ^
 *                              lfo * depth
 *
 * osc frequency is the vertical axis, panner is the horizontal axis,
 * voiceGain is distance, and the LFO only wakes up when it's close.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.noise = null;
  }

  /** Must be called from a user gesture — browsers refuse otherwise. */
  start() {
    if (this.ctx) return;
    const Ctor = window.AudioContext || window['webkitAudioContext'];
    const ctx = new Ctor();
    this.ctx = ctx;

    // A limiter on the way out, so a loud wall knock landing on top of a loud
    // monster can't sum past 1.0 and crackle.
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.15;
    this.limiter.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.limiter);

    this.panner = ctx.createStereoPanner();
    this.panner.connect(this.master);

    this.trem = ctx.createGain();
    this.trem.gain.value = 1;
    this.trem.connect(this.panner);

    this.lfo = ctx.createOscillator();
    this.lfo.type = 'sine';
    this.lfo.frequency.value = AUDIO_MAP.panicMinRate;
    this.lfoDepth = ctx.createGain();
    this.lfoDepth.gain.value = 0;
    this.lfo.connect(this.lfoDepth).connect(this.trem.gain);
    this.lfo.start();

    this.voice = ctx.createGain();
    this.voice.gain.value = 0;
    this.voice.connect(this.trem);

    // Two slightly detuned triangles. A bare sine is much harder to place in
    // the stereo field than something with a little beating and harmonics.
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'triangle';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.osc2.detune.value = 9;
    this.osc1.connect(this.voice);
    this.osc2.connect(this.voice);
    this.osc1.start();
    this.osc2.start();

    this.noise = makeNoiseBuffer(ctx, 0.4);
  }

  get ready() {
    return this.ctx !== null;
  }

  /** Drive the monster voice from this frame's mapped values. */
  updateMonster({ pan, freq, gain, tremolo }) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.panner.pan.setTargetAtTime(pan, now, SMOOTH);
    this.osc1.frequency.setTargetAtTime(freq, now, SMOOTH);
    this.osc2.frequency.setTargetAtTime(freq, now, SMOOTH);
    this.voice.gain.setTargetAtTime(gain, now, SMOOTH);
    // Keep the peak at unity and dip by `depth` on each pulse, so the tremolo
    // reads as throbbing rather than as an overall volume drop.
    this.trem.gain.setTargetAtTime(1 - tremolo.depth / 2, now, SMOOTH);
    this.lfoDepth.gain.setTargetAtTime(tremolo.depth / 2, now, SMOOTH);
    this.lfo.frequency.setTargetAtTime(tremolo.rate, now, 0.08);
  }

  silenceMonster() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.voice.gain.setTargetAtTime(0, now, 0.05);
    this.lfoDepth.gain.setTargetAtTime(0, now, 0.05);
    this.trem.gain.setTargetAtTime(1, now, 0.05);
  }

  beep(freq, { delay = 0, duration = 0.12, level = 0.3 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(level, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  /** Dull knock when the player walks into an edge, panned to the side hit. */
  thud(pan) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320; // a little more presence so it cuts through the drone
    const g = ctx.createGain();
    g.gain.setValueAtTime(1.1, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(lp).connect(g).connect(p).connect(this.master);
    src.start(t0);
    src.stop(t0 + 0.2);
  }

  death() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(300, t0);
    osc.frequency.exponentialRampToValueAtTime(45, t0 + 0.9);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.5, t0);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.0);
    osc.connect(og).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 1.05);

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, t0);
    lp.frequency.exponentialRampToValueAtTime(180, t0 + 0.5);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.45, t0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
    src.connect(lp).connect(ng).connect(this.master);
    src.start(t0);
    src.stop(t0 + 0.65);
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
}

function makeNoiseBuffer(ctx, seconds) {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}
