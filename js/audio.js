/* ============================================================
   Wizard's Chess — Web Audio synthesized sound effects
   (no external audio files; all sounds generated procedurally)
   ============================================================ */
(function (root) {
  'use strict';

  class SoundFX {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this.master = null;
      this.noiseBuf = null;
    }
    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return this.ctx;
      }
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      // gentle hall reverb (convolver with decay noise)
      const len = Math.floor(this.ctx.sampleRate * 1.6);
      const ir = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) * 0.55;
      }
      const conv = this.ctx.createConvolver(); conv.buffer = ir;
      this.wet = this.ctx.createGain(); this.wet.gain.value = 0.32;
      this.wet.connect(conv); conv.connect(this.master);
      this.master.connect(this.ctx.destination);
      // white noise buffer
      const nb = this.ctx.createBuffer(1, this.ctx.sampleRate * 1.2, this.ctx.sampleRate);
      const nd = nb.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;
      return this.ctx;
    }
    get on() { return this.enabled && this.ctx; }

    _env(gainNode, t0, peak, attack, decay) {
      const g = gainNode.gain;
      g.cancelScheduledValues(t0);
      g.setValueAtTime(0.0001, t0);
      g.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + attack);
      g.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
    }
    _tone({ type = 'sine', f0 = 440, f1 = null, dur = 0.25, peak = 0.2, attack = 0.005, delay = 0, dest = null }) {
      const ctx = this.ensure(); if (!ctx || !this.enabled) return;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t0);
      if (f1) osc.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t0 + dur);
      this._env(g, t0, peak, attack, dur);
      osc.connect(g); g.connect(dest || this.master); g.connect(this.wet);
      osc.start(t0); osc.stop(t0 + dur + attack + 0.05);
    }
    _noise({ dur = 0.2, peak = 0.25, filter = 'lowpass', f0 = 1200, f1 = 300, q = 0.8, delay = 0, attack = 0.004 }) {
      const ctx = this.ensure(); if (!ctx || !this.enabled) return;
      const t0 = ctx.currentTime + delay;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const flt = ctx.createBiquadFilter(); flt.type = filter; flt.Q.value = q;
      flt.frequency.setValueAtTime(f0, t0);
      if (f1) flt.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t0 + dur);
      const g = ctx.createGain(); this._env(g, t0, peak, attack, dur);
      src.connect(flt); flt.connect(g); g.connect(this.master); g.connect(this.wet);
      src.start(t0); src.stop(t0 + dur + 0.1);
    }

    /* ---- effect library ---- */
    ui() { this._tone({ type: 'triangle', f0: 660, f1: 440, dur: 0.07, peak: 0.08 }); }
    select() { this._tone({ type: 'sine', f0: 880, f1: 1320, dur: 0.08, peak: 0.07 }); }
    move() {
      this._noise({ dur: 0.09, peak: 0.16, filter: 'bandpass', f0: 900, f1: 480, q: 1.1 });
      this._tone({ type: 'sine', f0: 150, f1: 70, dur: 0.12, peak: 0.22 });
    }
    capture() {
      // heavy stone statue collision & shatter
      const ctx = this.ensure(); if (!ctx || !this.enabled) return;
      const t0 = ctx.currentTime;
      // sub boom
      this._tone({ type: 'sine', f0: 120, f1: 34, dur: 0.75, peak: 0.75, attack: 0.004 });
      this._tone({ type: 'triangle', f0: 70, f1: 28, dur: 0.6, peak: 0.45 });
      // impact crack
      this._noise({ dur: 0.09, peak: 0.5, filter: 'highpass', f0: 900, f1: 2600, q: 0.7 });
      this._noise({ dur: 0.42, peak: 0.42, filter: 'lowpass', f0: 1500, f1: 120, q: 0.9, delay: 0.02 });
      // debris scattering (series of short clicks)
      for (let i = 0; i < 12; i++) {
        const d = 0.05 + Math.random() * 0.75;
        this._noise({ dur: 0.03 + Math.random() * 0.05, peak: 0.09 + Math.random() * 0.13, filter: 'bandpass',
          f0: 900 + Math.random() * 2400, f1: 400 + Math.random() * 600, q: 2.2, delay: d });
      }
      // low rumble tail
      this._noise({ dur: 1.1, peak: 0.14, filter: 'lowpass', f0: 260, f1: 60, q: 0.6, delay: 0.05, attack: 0.05 });
    }
    castle() {
      this._noise({ dur: 0.12, peak: 0.2, filter: 'bandpass', f0: 700, f1: 380, q: 1 });
      this._tone({ type: 'sine', f0: 140, f1: 60, dur: 0.16, peak: 0.28 });
      this._noise({ dur: 0.12, peak: 0.2, filter: 'bandpass', f0: 750, f1: 420, q: 1, delay: 0.14 });
      this._tone({ type: 'sine', f0: 140, f1: 60, dur: 0.16, peak: 0.28, delay: 0.14 });
    }
    check() {
      this._tone({ type: 'sawtooth', f0: 196, f1: 185, dur: 0.7, peak: 0.12, attack: 0.01 });
      this._tone({ type: 'sawtooth', f0: 207.6, f1: 196, dur: 0.7, peak: 0.1, attack: 0.01 });
      this._tone({ type: 'sine', f0: 98, f1: 92, dur: 0.9, peak: 0.28 });
    }
    promote() {
      this._tone({ type: 'triangle', f0: 523, dur: 0.16, peak: 0.14 });
      this._tone({ type: 'triangle', f0: 659, dur: 0.16, peak: 0.14, delay: 0.09 });
      this._tone({ type: 'triangle', f0: 784, dur: 0.16, peak: 0.15, delay: 0.18 });
      this._tone({ type: 'triangle', f0: 1046, dur: 0.4, peak: 0.17, delay: 0.27 });
    }
    eliminate() {
      this._tone({ type: 'sawtooth', f0: 220, f1: 55, dur: 0.9, peak: 0.22, attack: 0.01 });
      this._tone({ type: 'sine', f0: 90, f1: 40, dur: 1.1, peak: 0.5 });
      this._noise({ dur: 0.9, peak: 0.25, filter: 'lowpass', f0: 800, f1: 90, delay: 0.05 });
    }
    win() {
      [392, 523, 659, 784, 1046].forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 0.5, peak: 0.18, delay: i * 0.13 }));
      this._tone({ type: 'sine', f0: 196, dur: 1.4, peak: 0.18, delay: 0.1 });
    }
    lose() {
      [392, 349, 294, 220].forEach((f, i) => this._tone({ type: 'sawtooth', f0: f, f1: f * 0.94, dur: 0.55, peak: 0.12, delay: i * 0.18 }));
      this._tone({ type: 'sine', f0: 98, dur: 1.5, peak: 0.25, delay: 0.2 });
    }
    draw() {
      [330, 392, 330, 392].forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 0.4, peak: 0.13, delay: i * 0.2 }));
    }
  }

  root.SoundFX = SoundFX;
})(typeof window !== 'undefined' ? window : globalThis);
