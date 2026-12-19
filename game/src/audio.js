// All sound is synthesised with WebAudio — no audio files, no network.
// A puttering radial engine, wind over the wings, a chime for each mail
// ring and a soft thud when the floats meet the gravel.

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.muted = false;
  }

  // Browsers insist on a user gesture before audio; call this from one.
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startWind();
  }

  startEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const putter = ctx.createOscillator();
    putter.type = 'square';
    putter.frequency.value = 27;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(filter);
    putter.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    putter.start();
    this.putter = putter;
  }

  startWind() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.92 + white * 0.08; // brown-ish, softer than white
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    source.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();
  }

  // Continuous update: engine note follows throttle, wind follows speed.
  update(throttle, speed, airborne) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 48 + throttle * 95;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.putter.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.05 + throttle * 0.11, t, 0.1);
    const wind = airborne ? Math.min(0.22, speed / 320) : speed / 900;
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
  }

  tone(freq, start, duration, type = 'sine', volume = 0.18) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + start;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  ringChime(perfect) {
    this.tone(880, 0, 0.5, 'sine', 0.16);
    this.tone(1318, 0.09, 0.6, 'sine', 0.14);
    if (perfect) this.tone(1760, 0.18, 0.7, 'sine', 0.12);
  }

  touchdown(gentle) {
    this.tone(gentle ? 140 : 90, 0, 0.35, 'triangle', 0.25);
    if (gentle) {
      this.tone(659, 0.12, 0.5, 'sine', 0.12);
      this.tone(988, 0.24, 0.8, 'sine', 0.12);
    }
  }

  crash() {
    this.tone(70, 0, 0.9, 'sawtooth', 0.22);
    this.tone(45, 0.05, 1.1, 'triangle', 0.28);
  }

  stallWarning() {
    this.tone(1180, 0, 0.14, 'square', 0.05);
  }

  // A soft two-note post horn when a mission begins.
  postHorn() {
    this.tone(392, 0, 0.4, 'triangle', 0.14);
    this.tone(587, 0.16, 0.55, 'triangle', 0.14);
  }

  click() {
    this.tone(520, 0, 0.08, 'triangle', 0.08);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
