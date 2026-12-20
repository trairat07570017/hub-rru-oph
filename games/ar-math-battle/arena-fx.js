/**
 * Canvas VFX Renderer: AI plasma beams, hit explosions, floating sparks, & subtle pose skeletons
 */
export class ArenaFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.beams = [];
    this.particles = [];
    this.rings = [];
    this.lastTime = performance.now();
    this.width = 1;
    this.height = 1;
    this.resize();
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

  fireBeam(fromX, fromY, toX, toY, color = '#38bdf8') {
    this.beams.push({
      fromX, fromY, toX, toY, color,
      age: 0,
      duration: 0.42,
    });
    this.spawnExplosion(toX, toY, color, 28);
  }

  spawnExplosion(x, y, color = '#f472b6', count = 24) {
    this.rings.push({ x, y, color, age: 0, duration: 0.48, maxRadius: 96 });
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 110 + Math.random() * 260;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + Math.random() * 5,
        color: i % 3 === 0 ? '#ffffff' : color,
        age: 0,
        duration: 0.45 + Math.random() * 0.35,
      });
    }
  }

  drawSkeletons(skeletons) {
    if (!skeletons || skeletons.length === 0) return;
    const ctx = this.ctx;
    ctx.save();
    for (const sk of skeletons) {
      ctx.strokeStyle = sk.color;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.48;
      ctx.beginPath();
      for (const [a, b] of sk.segments) {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  render(skeletons = []) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Optional light cyber skeleton overlay
    this.drawSkeletons(skeletons);

    // Expanding shockwave rings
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

    // Plasma laser beams
    this.beams = this.beams.filter((b) => {
      b.age += dt;
      if (b.age >= b.duration) return false;
      const t = b.age / b.duration;
      const alpha = 1 - Math.pow(t, 2);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      // Outer glow
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 22 * (1 - t * 0.6);
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.moveTo(b.fromX, b.fromY);
      ctx.lineTo(b.toX, b.toY);
      ctx.stroke();

      // Core white hot beam
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.moveTo(b.fromX, b.fromY);
      ctx.lineTo(b.toX, b.toY);
      ctx.stroke();
      ctx.restore();
      return true;
    });

    // Sparks / particles
    this.particles = this.particles.filter((p) => {
      p.age += dt;
      if (p.age >= p.duration) return false;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy = p.vy * 0.96 + 220 * dt;
      const alpha = 1 - p.age / p.duration;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha + 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    });
  }
}
