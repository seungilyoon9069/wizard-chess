/* ============================================================
   Wizard's Chess — Canvas FX: ambient embers + stone shatter physics
   ============================================================ */
(function (root) {
  'use strict';

  const IVORY = ['#f3ead8', '#e6d8bd', '#d2c09d', '#b49d78', '#fbf5e6'];
  const OBSIDIAN = ['#191a1e', '#26272d', '#383a43', '#4f515c', '#8b8d99'];
  const CRIMSON = ['#ff6a4a', '#ffb347', '#ffe08a'];

  class FX {
    constructor(canvas) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.min(2, root.devicePixelRatio || 1);
      this.parts = [];
      this.embers = [];
      this.running = false;
      this.resize = this.resize.bind(this);
      this.tick = this.tick.bind(this);
      root.addEventListener('resize', this.resize);
      this.resize();
    }
    resize() {
      const w = root.innerWidth, h = root.innerHeight;
      this.w = w; this.h = h;
      this.cv.width = Math.round(w * this.dpr);
      this.cv.height = Math.round(h * this.dpr);
      this.cv.style.width = w + 'px';
      this.cv.style.height = h + 'px';
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (this.embers.length === 0) this._initEmbers();
    }
    _initEmbers() {
      for (let i = 0; i < 34; i++) this.embers.push(this._newEmber(true));
    }
    _newEmber(anywhere) {
      return {
        x: Math.random() * this.w,
        y: anywhere ? Math.random() * this.h : this.h + 10 + Math.random() * 40,
        vy: -(0.12 + Math.random() * 0.42),
        vx: (Math.random() - 0.5) * 0.25,
        r: 0.7 + Math.random() * 1.7,
        a: 0.25 + Math.random() * 0.5,
        ph: Math.random() * Math.PI * 2,
        warm: Math.random() < 0.8
      };
    }
    start() {
      if (this.running) return;
      this.running = true;
      requestAnimationFrame(this.tick);
    }
    tick(t) {
      if (!this.running) return;
      const ctx = this.ctx, w = this.w, h = this.h;
      ctx.clearRect(0, 0, w, h);
      // --- ambient embers ---
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const e of this.embers) {
        e.y += e.vy * (0.7 + 0.4 * Math.sin(t * 0.001 + e.ph));
        e.x += e.vx + Math.sin(t * 0.0013 + e.ph) * 0.22;
        const flick = 0.55 + 0.45 * Math.sin(t * 0.006 + e.ph);
        const a = e.a * flick;
        const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r * 4.2);
        if (e.warm) { g.addColorStop(0, `rgba(255,190,104,${a})`); g.addColorStop(0.4, `rgba(255,128,52,${a * 0.5})`); g.addColorStop(1, 'rgba(255,90,20,0)'); }
        else { g.addColorStop(0, `rgba(190,214,255,${a * 0.8})`); g.addColorStop(1, 'rgba(140,170,255,0)'); }
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 4.2, 0, Math.PI * 2); ctx.fill();
        if (e.y < -20 || e.x < -30 || e.x > w + 30) Object.assign(e, this._newEmber(false));
      }
      ctx.restore();

      // --- physics particles ---
      const ground = this.groundY || (h * 0.9);
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        p.life += 1;
        if (p.type === 'ring') {
          p.r += p.vr;
          const k = 1 - p.life / p.max;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color; ctx.globalAlpha = Math.max(0, k * 0.8); ctx.lineWidth = 2 + 6 * k;
          ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r, p.r * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
          if (p.life >= p.max) this.parts.splice(i, 1);
          continue;
        }
        if (p.type === 'dust') {
          p.x += p.vx; p.y += p.vy; p.vx *= 0.97; p.vy *= 0.97; p.r += p.vr;
          const k = 1 - p.life / p.max;
          ctx.save();
          ctx.globalAlpha = Math.max(0, k * k * 0.42);
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
          if (p.life >= p.max) this.parts.splice(i, 1);
          continue;
        }
        // shard / spark
        p.vy += p.g;
        p.x += p.vx; p.y += p.vy;
        p.rot += p.vr;
        if (p.y > ground && p.vy > 0 && p.bounces < 3) {
          p.y = ground;
          p.vy *= -0.36; p.vx *= 0.7; p.vr *= 0.55; p.bounces++;
          if (Math.abs(p.vy) < 0.6) { p.vy = 0; p.vx *= 0.6; p.vr = 0; }
        }
        const k = 1 - p.life / p.max;
        const alpha = k > 0.25 ? 1 : Math.max(0, k / 0.25);
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = alpha;
        if (p.type === 'spark') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color; ctx.lineWidth = p.size * 0.5;
          ctx.beginPath(); ctx.moveTo(-p.size, 0); ctx.lineTo(p.size, 0); ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          const v = p.verts;
          ctx.moveTo(v[0][0] * p.size, v[0][1] * p.size);
          for (let j = 1; j < v.length; j++) ctx.lineTo(v[j][0] * p.size, v[j][1] * p.size);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = p.edge; ctx.lineWidth = 0.6; ctx.globalAlpha = alpha * 0.55; ctx.stroke();
        }
        ctx.restore();
        if (p.life >= p.max || p.y > h + 60) this.parts.splice(i, 1);
      }
    }

    /* Shatter explosion at viewport coordinates */
    explosion(cx, cy, palette /* 'w' | 'b' */) {
      const cols = palette === 'b' ? OBSIDIAN : IVORY;
      const edge = palette === 'b' ? 'rgba(200,205,225,0.9)' : 'rgba(80,60,30,0.85)';
      const scale = Math.max(0.8, Math.min(1.5, (this.w / 390)));
      // stone shards
      for (let i = 0; i < 38; i++) {
        const ang = Math.random() * Math.PI * 2;
        const sp = (3.2 + Math.random() * 9.5) * scale;
        const nv = 3 + Math.floor(Math.random() * 3);
        const verts = [];
        for (let v = 0; v < nv; v++) {
          const a = (v / nv) * Math.PI * 2 + Math.random() * 0.8;
          const rr = 0.55 + Math.random() * 0.6;
          verts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
        }
        this.parts.push({
          type: 'shard', x: cx + (Math.random() - 0.5) * 14, y: cy + (Math.random() - 0.5) * 14,
          vx: Math.cos(ang) * sp * (0.6 + Math.random() * 0.7),
          vy: Math.sin(ang) * sp * 0.75 - (2.5 + Math.random() * 5.5) * scale,
          g: 0.42 * scale, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4,
          size: (3.2 + Math.random() * 6.5) * scale, verts, color: cols[Math.floor(Math.random() * cols.length)],
          edge, life: 0, max: 120 + Math.floor(Math.random() * 55), bounces: 0
        });
      }
      // hot sparks
      for (let i = 0; i < 22; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;
        const sp = (4 + Math.random() * 10) * scale;
        this.parts.push({
          type: 'spark', x: cx, y: cy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.8,
          g: 0.22 * scale, rot: ang, vr: 0, size: (2 + Math.random() * 4) * scale,
          color: CRIMSON[Math.floor(Math.random() * CRIMSON.length)], life: 0, max: 28 + Math.floor(Math.random() * 28), bounces: 9
        });
      }
      // dust clouds
      for (let i = 0; i < 16; i++) {
        const ang = Math.random() * Math.PI * 2;
        this.parts.push({
          type: 'dust', x: cx + Math.cos(ang) * 10 * scale, y: cy + Math.sin(ang) * 8 * scale,
          vx: Math.cos(ang) * (0.5 + Math.random() * 1.5) * scale, vy: Math.sin(ang) * (0.4 + Math.random()) * scale - 0.3,
          r: (10 + Math.random() * 18) * scale, vr: (0.35 + Math.random() * 0.9) * scale,
          color: palette === 'b' ? '128,128,140' : '214,202,178',
          life: 0, max: 70 + Math.floor(Math.random() * 45)
        });
      }
      // shock ring
      this.parts.push({ type: 'ring', x: cx, y: cy, r: 6 * scale, vr: 7.5 * scale, color: palette === 'b' ? '#ff6a4a' : '#ffd88a', life: 0, max: 26 });
      this.start();
    }

    /* small dust puff for eliminations etc. */
    puff(cx, cy) {
      for (let i = 0; i < 14; i++) {
        const ang = Math.random() * Math.PI * 2;
        this.parts.push({
          type: 'dust', x: cx, y: cy, vx: Math.cos(ang) * (0.4 + Math.random() * 1.2), vy: Math.sin(ang) * (0.4 + Math.random()) - 0.3,
          r: 8 + Math.random() * 16, vr: 0.5 + Math.random() * 0.7, color: '170,170,180', life: 0, max: 55 + Math.floor(Math.random() * 30)
        });
      }
      this.start();
    }
  }

  root.FX = FX;
})(typeof window !== 'undefined' ? window : globalThis);
