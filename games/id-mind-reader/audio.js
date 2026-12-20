/**
 * Zero-dependency Web Audio API synthesizer for AI Mind Reader SFX.
 */
export class MindReaderAudio {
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

  isMuted() {
    return this.muted;
  }

  _tone({ freq = 440, endFreq = null, duration = 0.12, type = 'sine', gain = 0.09, delay = 0 }) {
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
    g.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  playTap(digit = null) {
    const base = digit === null ? 520 : 420 + digit * 28;
    this._tone({ freq: base, endFreq: base * 1.08, duration: 0.055, type: 'triangle', gain: 0.05 });
  }

  playDelete() {
    this._tone({ freq: 340, endFreq: 210, duration: 0.065, type: 'sine', gain: 0.05 });
  }

  playBlank() {
    this._tone({ freq: 640, endFreq: 480, duration: 0.08, type: 'triangle', gain: 0.055 });
  }

  playShuffle() {
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      this._tone({ freq, duration: 0.075, type: 'triangle', gain: 0.05, delay: i * 0.045 });
    });
  }

  playScanTick(step = 0) {
    const freq = 360 + (step % 12) * 34;
    this._tone({ freq, duration: 0.045, type: 'sine', gain: 0.032 });
  }

  playRevealExact() {
    // Crisp holographic magic chord
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this._tone({ freq, duration: 0.34, type: i === 3 ? 'triangle' : 'sine', gain: 0.07, delay: i * 0.065 });
    });
  }

  playRevealAmbiguous() {
    // Intriguing dual-note shimmer
    [440, 554.37, 659.25].forEach((freq, i) => {
      this._tone({ freq, duration: 0.28, type: 'triangle', gain: 0.065, delay: i * 0.08 });
    });
  }

  playRevealBlindSpot() {
    // Playful easter-egg fanfare
    const notes = [392, 523.25, 659.25, 587.33, 783.99];
    notes.forEach((freq, i) => {
      this._tone({ freq, duration: 0.16, type: 'triangle', gain: 0.07, delay: i * 0.07 });
    });
  }

  playRevealInvalid() {
    this._tone({ freq: 300, endFreq: 220, duration: 0.18, type: 'sawtooth', gain: 0.045 });
    this._tone({ freq: 240, endFreq: 165, duration: 0.22, type: 'sawtooth', gain: 0.04, delay: 0.14 });
  }

  playCelebration() {
    [587.33, 739.99, 880, 1174.66].forEach((freq, i) => {
      this._tone({ freq, duration: 0.26, type: 'triangle', gain: 0.07, delay: i * 0.055 });
    });
  }
}
