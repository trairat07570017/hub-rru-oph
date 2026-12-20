/**
 * Lightweight Web Audio synthesizer for Markov RPS.
 * Zero external audio assets — works offline and respects mute toggle.
 */
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, duration = 0.08, type = 'sine', volume = 0.08, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTick(step = 1) {
    const freqs = { 3: 392, 2: 493.88, 1: 587.33 };
    this.tone(freqs[step] || 440, 0.09, 'triangle', 0.09);
  }

  playShoot() {
    this.tone(783.99, 0.14, 'triangle', 0.11);
    this.tone(1046.5, 0.16, 'sine', 0.07, 0.04);
  }

  playSeal() {
    this.tone(520, 0.06, 'sine', 0.05);
    this.tone(740, 0.08, 'sine', 0.04, 0.045);
  }

  playWin() {
    this.tone(523.25, 0.1, 'triangle', 0.09, 0);
    this.tone(659.25, 0.11, 'triangle', 0.09, 0.07);
    this.tone(783.99, 0.22, 'triangle', 0.1, 0.14);
  }

  playLose() {
    this.tone(329.63, 0.12, 'sawtooth', 0.045, 0);
    this.tone(246.94, 0.22, 'sawtooth', 0.04, 0.09);
  }

  playTie() {
    this.tone(440, 0.1, 'sine', 0.06, 0);
    this.tone(440, 0.12, 'sine', 0.05, 0.09);
  }

  playMatchEnd(winner) {
    if (winner === 'player') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.tone(f, 0.22, 'triangle', 0.09, i * 0.085);
      });
    } else if (winner === 'ai') {
      [440, 392, 349.23, 293.66].forEach((f, i) => {
        this.tone(f, 0.2, 'triangle', 0.07, i * 0.085);
      });
    } else {
      [440, 523.25, 440].forEach((f, i) => {
        this.tone(f, 0.18, 'sine', 0.07, i * 0.1);
      });
    }
  }
}
