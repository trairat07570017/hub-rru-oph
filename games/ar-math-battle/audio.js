/**
 * Zero-dependency Web Audio API synthesizer with theme-aware fantasy SFX
 */
export class BattleAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
  }

  _tone({ freq = 440, endFreq = null, duration = 0.12, type = 'sine', gain = 0.12, delay = 0 }) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noiseBurst(duration = 0.28, gain = 0.16, startFreq = 900, endFreq = 140) {
    if (this.muted || !this.ctx) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(startFreq, this.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), this.ctx.currentTime + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start();
  }

  playHoverStart(themeId = 'mecha') {
    if (themeId === 'celestial') {
      this._tone({ freq: 880, endFreq: 1320, duration: 0.09, type: 'sine', gain: 0.045 });
    } else if (themeId === 'mages') {
      this._tone({ freq: 620, endFreq: 860, duration: 0.08, type: 'triangle', gain: 0.045 });
    } else {
      this._tone({ freq: 520, endFreq: 680, duration: 0.07, type: 'triangle', gain: 0.05 });
    }
  }

  playTick() {
    this._tone({ freq: 880, duration: 0.05, type: 'sine', gain: 0.04 });
  }

  playLaserHit(themeId = 'mecha') {
    switch (themeId) {
      case 'mages':
        // Arcane thunder crack + crystalline chime
        this._tone({ freq: 1180, endFreq: 210, duration: 0.24, type: 'sawtooth', gain: 0.09 });
        this._noiseBurst(0.28, 0.14, 2400, 300);
        this._tone({ freq: 659, duration: 0.18, type: 'triangle', gain: 0.08, delay: 0.05 });
        this._tone({ freq: 988, duration: 0.22, type: 'sine', gain: 0.08, delay: 0.1 });
        break;
      case 'dragons':
        // Elemental dragon roar whoosh
        this._noiseBurst(0.45, 0.19, 1400, 120);
        this._tone({ freq: 240, endFreq: 75, duration: 0.34, type: 'sawtooth', gain: 0.11 });
        this._tone({ freq: 523, duration: 0.12, type: 'triangle', gain: 0.07, delay: 0.12 });
        break;
      case 'celestial':
        // Shimmering starlight harp burst
        [784, 988, 1175, 1568].forEach((f, i) => {
          this._tone({ freq: f, duration: 0.22, type: 'sine', gain: 0.085, delay: i * 0.055 });
        });
        this._noiseBurst(0.18, 0.07, 3600, 1200);
        break;
      default:
        // Cyber mecha plasma laser
        this._tone({ freq: 920, endFreq: 180, duration: 0.2, type: 'sawtooth', gain: 0.11 });
        this._noiseBurst(0.3, 0.16, 900, 140);
        this._tone({ freq: 523, duration: 0.1, type: 'triangle', gain: 0.09, delay: 0.06 });
        this._tone({ freq: 784, duration: 0.16, type: 'triangle', gain: 0.1, delay: 0.14 });
        break;
    }
  }

  playWrong() {
    this._tone({ freq: 220, endFreq: 140, duration: 0.2, type: 'sawtooth', gain: 0.09 });
    this._tone({ freq: 170, endFreq: 110, duration: 0.22, type: 'square', gain: 0.06, delay: 0.09 });
  }

  playTimeout() {
    this._tone({ freq: 340, endFreq: 110, duration: 0.32, type: 'triangle', gain: 0.11 });
    this._noiseBurst(0.24, 0.12);
  }

  playStart() {
    this._tone({ freq: 392, duration: 0.09, type: 'triangle', gain: 0.09, delay: 0 });
    this._tone({ freq: 523, duration: 0.09, type: 'triangle', gain: 0.09, delay: 0.09 });
    this._tone({ freq: 659, duration: 0.16, type: 'triangle', gain: 0.11, delay: 0.18 });
  }

  playVictory() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this._tone({ freq: f, duration: i === 3 ? 0.36 : 0.12, type: 'triangle', gain: 0.11, delay: i * 0.11 });
    });
  }
}
