/**
 * Arcade-Grade Fantasy VFX Renderer
 * Supports themed projectiles (lightning, breath, laser, starlight),
 * ambient atmosphere particles, shockwaves, floating combat text, and pose skeletons.
 */
const MAX_PARTICLES = 120;
const AMBIENT_COUNT = 18;

export class ArenaFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.beams = [];
    this.particles = [];
    this.rings = [];
    this.texts = [];
    this.ambient = [];
    this.ambientStyle = 'runes';
    this.p1Color = '#38bdf8';
    this.p2Color = '#c084fc';
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    this.lastTime = performance.now();
    this.width = 1;
    this.height = 1;
    this.resize();
    this._seedAmbient();
  }

  setTheme(theme) {
    this.ambientStyle = theme.ambient || 'runes';
    this.p1Color = theme.p1Color || '#38bdf8';
    this.p2Color = theme.p2Color || '#c084fc';
    this._seedAmbient();
  }

  _seedAmbient() {
    this.ambient = [];
    if (this.reducedMotion) return;
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      this.ambient.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vy: this.ambientStyle === 'embers' ? -(22 + Math.random() * 28) : (12 + Math.random() * 18),
        vx: (Math.random() - 0.5) * 18,
        size: 2.5 + Math.random() * 4.5,
        phase: Math.random() * Math.PI * 2,
        isP1: i % 2 === 0,
      });
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  fireBeam(fromX, fromY, toX, toY, color = '#38bdf8', style = 'laser') {
    this.beams.push({
      fromX, fromY, toX, toY, color, style,
      age: 0,
      duration: style === 'breath' ? 0.52 : 0.44,
      seed: Math.random() * 1000,
    });
    this.spawnExplosion(toX, toY, color, 26, style);
  }

  spawnExplosion(x, y, color = '#f472b6', count = 24, style = 'laser') {
    this.rings.push({ x, y, color, age: 0, duration: 0.48, maxRadius: 92 });
    const allow = Math.max(0, MAX_PARTICLES - this.particles.length);
    const n = Math.min(count, allow);
    for (let i = 0; i < n; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(1, n) + (Math.random() - 0.5) * 0.45;
      const speed = 110 + Math.random() * 260;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: style === 'starlight' ? 5 + Math.random() * 5 : 3 + Math.random() * 5,
        color: i % 3 === 0 ? '#ffffff' : color,
        shape: style === 'starlight' ? 'star' : (style === 'breath' ? 'diamond' : 'circle'),
        age: 0,
        duration: 0.45 + Math.random() * 0.35,
      });
    }
  }

  spawnFloatingText(x, y, text, color = '#fde047', size = 28) {
    this.texts.push({
      x, y, text, color, size,
      age: 0,
      duration: 1.05,
    });
  }

  drawSkeletons(skeletons) {
    if (!skeletons || skeletons.length === 0) return;
    const ctx = this.ctx;
    ctx.save();
    for (const sk of skeletons) {
      ctx.strokeStyle = sk.color;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      for (const [a, b] of sk.segments) {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawAmbient(dt, now) {
    if (this.reducedMotion || this.ambient.length === 0) return;
    const ctx = this.ctx;
    ctx.save();
    for (const a of this.ambient) {
      a.x += a.vx * dt + Math.sin(now * 0.001 + a.phase) * 0.3;
      a.y += a.vy * dt;
      if (a.y < -12) { a.y = this.height + 12; a.x = Math.random() * this.width; }
      if (a.y > this.height + 12) { a.y = -12; a.x = Math.random() * this.width; }
      if (a.x < -12) a.x = this.width + 12;
      if (a.x > this.width + 12) a.x = -12;

      const color = a.isP1 ? this.p1Color : this.p2Color;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.25 + 0.14 * Math.sin(now * 0.002 + a.phase);
      if (this.ambientStyle === 'petals') {
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.rotate(now * 0.0012 + a.phase);
        ctx.beginPath();
        ctx.ellipse(0, 0, a.size * 1.3, a.size * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (this.ambientStyle === 'runes') {
        this._drawStar(ctx, a.x, a.y, a.size, 4);
      } else {
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawBeam(b, t) {
    const ctx = this.ctx;
    const alpha = 1 - Math.pow(t, 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 24;

    if (b.style === 'lightning') {
      // Jagged arcane lightning bolt
      const segments = 10;
      const dx = b.toX - b.fromX;
      const dy = b.toY - b.fromY;
      const perpX = -dy / Math.hypot(dx, dy || 1);
      const perpY = dx / Math.hypot(dx, dy || 1);
      ctx.beginPath();
      ctx.moveTo(b.fromX, b.fromY);
      for (let i = 1; i < segments; i++) {
        const p = i / segments;
        const jitter = Math.sin(b.seed + i * 7.3 + t * 28) * 32 * (1 - t * 0.4);
        ctx.lineTo(b.fromX + dx * p + perpX * jitter, b.fromY + dy * p + perpY * jitter);
      }
      ctx.lineTo(b.toX, b.toY);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 14 * (1 - t * 0.5);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4.5 * (1 - t * 0.5);
      ctx.stroke();
    } else if (b.style === 'breath') {
      // Elemental dragon breath stream (widening cone of energy puffs)
      const head = Math.min(1, t * 1.45);
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const p = (i / steps) * head;
        const wobble = Math.sin(b.seed + i * 1.9 + t * 18) * 14 * p;
        const cx = b.fromX + (b.toX - b.fromX) * p;
        const cy = b.fromY + (b.toY - b.fromY) * p + wobble;
        const r = (10 + p * 26) * (1 - t * 0.45);
        ctx.fillStyle = i % 3 === 0 ? '#ffffff' : b.color;
        ctx.globalAlpha = alpha * (0.45 + 0.35 * p);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b.style === 'starlight') {
      // Curving celestial comet trail + big star head
      const midX = (b.fromX + b.toX) / 2;
      const midY = Math.min(b.fromY, b.toY) - 110;
      ctx.beginPath();
      ctx.moveTo(b.fromX, b.fromY);
      ctx.quadraticCurveTo(midX, midY, b.toX, b.toY);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 16 * (1 - t * 0.6);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5 * (1 - t * 0.5);
      ctx.stroke();
      // Traveling star crest
      const p = Math.min(1, t * 1.6);
      const q = 1 - p;
      const sx = q * q * b.fromX + 2 * q * p * midX + p * p * b.toX;
      const sy = q * q * b.fromY + 2 * q * p * midY + p * p * b.toY;
      ctx.fillStyle = '#ffffff';
      this._drawStar(ctx, sx, sy, 20 * (1 - t * 0.3), 5);
    } else {
      // Twin parallel mecha plasma beams
      const offsets = [-8, 8];
      offsets.forEach((off) => {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 11 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.moveTo(b.fromX, b.fromY + off);
        ctx.lineTo(b.toX, b.toY + off * 0.4);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.5 * (1 - t * 0.5);
        ctx.stroke();
        ctx.shadowBlur = 24;
      });
    }
    ctx.restore();
  }

  _drawStar(ctx, x, y, r, points = 4) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const ang = (Math.PI * i) / points - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.42;
      const px = x + Math.cos(ang) * rad;
      const py = y + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  render(skeletons = []) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Subtle floating atmosphere
    this._drawAmbient(dt, now);

    // Optional cyber skeleton overlay
    this.drawSkeletons(skeletons);

    // Shockwave rings
    this.rings = this.rings.filter((r) => {
      r.age += dt;
      if (r.age >= r.duration) return false;
      const t = r.age / r.duration;
      const radius = 14 + r.maxRadius * (1 - Math.pow(1 - t, 3));
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.lineWidth = 6 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return true;
    });

    // Themed projectiles / beams
    this.beams = this.beams.filter((b) => {
      b.age += dt;
      if (b.age >= b.duration) return false;
      this._drawBeam(b, b.age / b.duration);
      return true;
    });

    // Sparks / particles
    this.particles = this.particles.filter((p) => {
      p.age += dt;
      if (p.age >= p.duration) return false;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy = p.vy * 0.96 + 210 * dt;
      const alpha = 1 - p.age / p.duration;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      if (p.shape === 'star') {
        this._drawStar(ctx, p.x, p.y, p.size * alpha + 2, 4);
      } else if (p.shape === 'diamond') {
        this._drawStar(ctx, p.x, p.y, p.size * alpha + 2, 2);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha + 1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return true;
    });

    // Floating combat callout text
    this.texts = this.texts.filter((tx) => {
      tx.age += dt;
      if (tx.age >= tx.duration) return false;
      const t = tx.age / tx.duration;
      const y = tx.y - 68 * (1 - Math.pow(1 - t, 2));
      const scale = t < 0.16 ? 0.6 + (t / 0.16) * 0.55 : 1.15 - (t - 0.16) * 0.2;
      ctx.save();
      ctx.globalAlpha = t > 0.68 ? 1 - (t - 0.68) / 0.32 : 1;
      ctx.translate(tx.x, y);
      ctx.scale(scale, scale);
      ctx.font = `800 ${tx.size}px "Space Grotesk", "Noto Sans Thai", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(5, 8, 17, 0.92)';
      ctx.strokeText(tx.text, 0, 0);
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.text, 0, 0);
      ctx.restore();
      return true;
    });
  }
}
