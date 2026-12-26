// audio.js — every sound is synthesised here (no audio files): whistle, kick, net, crowd, little tunes.
// The coach's voice uses the Claude voice when the page is an artifact, else the browser's own voice.
export class Sound {
  constructor() { this.on = true; this.voiceOn = true; this.ctx = null; this.tts = null; this.lang = 'fr'; this.spoken = ''; }

  /** Must be called from a tap: browsers only start audio after a gesture. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.55;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = w * 0.5 + last * 6; }
      this.noiseBuf = buf;
    } catch (e) { this.ctx = null; }
    this.connectVoice();
  }

  async connectVoice() {
    try { if (window.claude && window.claude.use) this.tts = await window.claude.use('tts'); } catch (e) { this.tts = null; }
  }

  tone(freq, t0, dur, { type = 'sine', vol = 0.3, to = null, attack = 0.005 } = {}) {
    const c = this.ctx; if (!c || !this.on) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05);
  }

  noise(t0, dur, { vol = 0.3, freq = 1200, q = 0.8, type = 'bandpass', to = null, attack = 0.01 } = {}) {
    const c = this.ctx; if (!c || !this.on) return;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  /** a stroke is finished: the notes climb a happy scale */
  step(i = 0) { const scale = [523, 587, 659, 784, 880, 1047, 1175, 1319]; this.tone(scale[Math.min(i, scale.length - 1)], this.now, 0.16, { type: 'triangle', vol: 0.22 }); }
  letter() { const t = this.now; [659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.07, 0.2, { type: 'triangle', vol: 0.24 })); }
  tap() { this.tone(440, this.now, 0.06, { type: 'triangle', vol: 0.12 }); }
  nudge() { this.tone(330, this.now, 0.12, { type: 'sine', vol: 0.1, to: 392 }); }
  whistle(long = false) {
    const t = this.now, d = long ? 0.7 : 0.16;
    for (const f of [2350, 2520]) this.tone(f, t, d, { type: 'square', vol: 0.05, attack: 0.01 });
    this.noise(t, d, { vol: 0.07, freq: 2500, q: 6 });
    if (!long) { for (const f of [2350, 2520]) this.tone(f, t + 0.22, 0.28, { type: 'square', vol: 0.05 }); this.noise(t + 0.22, 0.28, { vol: 0.07, freq: 2500, q: 6 }); }
  }
  kick() { const t = this.now; this.tone(170, t, 0.2, { vol: 0.7, to: 45 }); this.noise(t, 0.07, { vol: 0.35, freq: 900, q: 0.5 }); }
  pass() { const t = this.now; this.tone(210, t, 0.12, { vol: 0.35, to: 70 }); this.noise(t, 0.05, { vol: 0.16, freq: 1100, q: 0.5 }); }
  net() { const t = this.now; this.noise(t, 0.5, { vol: 0.3, freq: 3800, q: 0.6, to: 700 }); this.tone(110, t, 0.25, { vol: 0.2, to: 60 }); }
  bar() { const t = this.now; for (const f of [820, 1237, 1710, 2450]) this.tone(f, t, 0.7, { type: 'sine', vol: 0.12 }); }
  crowd(dur = 3.2, vol = 0.34) {
    const t = this.now;
    this.noise(t, dur, { vol, freq: 900, q: 0.5, to: 1500, attack: 0.25 });
    this.noise(t, dur * 0.8, { vol: vol * 0.6, freq: 2400, q: 0.7, attack: 0.4 });
    this.noise(t, dur, { vol: vol * 0.7, freq: 380, q: 0.6, attack: 0.3 });
  }
  murmur() { this.noise(this.now, 2.4, { vol: 0.05, freq: 700, q: 0.4, attack: 0.8 }); }
  goal() {
    const t = this.now;
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, t + 0.1 + i * 0.11, 0.26, { type: 'square', vol: 0.09 }));
    [262, 330, 392].forEach((f) => this.tone(f, t + 0.1, 0.9, { type: 'sawtooth', vol: 0.05 }));
    this.crowd();
  }
  fanfare() {
    const t = this.now;
    [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.16, 0.34, { type: 'square', vol: 0.1 }));
    this.crowd(4.5, 0.3);
  }
  star() { const t = this.now; this.tone(1319, t, 0.12, { type: 'triangle', vol: 0.2 }); this.tone(1760, t + 0.08, 0.2, { type: 'triangle', vol: 0.2 }); }

  /** The coach speaks a short cue (only when the voice toggle is on). */
  say(text, lang = this.lang) {
    if (!this.on || !this.voiceOn || !text) return;
    this.spoken = text;
    if (this.tts) {
      this.tts.speak(text, { language: lang, rate: 0.95 }).catch((e) => { if (e && (e.code === 'not_granted')) this.tts = null; });
      return;
    }
    try {
      const sy = window.speechSynthesis; if (!sy) return;
      sy.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === 'en' ? 'en-US' : 'fr-FR'; u.rate = 0.92; u.pitch = 1.1;
      sy.speak(u);
    } catch (e) { /* no voice on this device: the text is on screen anyway */ }
  }
  hush() { try { if (this.tts) this.tts.stop(); else if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
  buzz(ms = 12) { try { if (this.on && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* ignore */ } }
}
