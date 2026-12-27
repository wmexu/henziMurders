class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.7;
  private discoTimer: number | null = null;
  private discoStep = 0;

  // Fire emergency continuous audio nodes (100% leak-free, zero overlapping loops!)
  private fireActive = false;
  private sirenTimer: number | null = null;
  private sirenStep = 0;
  private crackleTimer: number | null = null;
  private fireRoarSrc: AudioBufferSourceNode | null = null;
  private fireRoarGain: GainNode | null = null;

  // Pressurized Fire Extinguisher CO2 spray hiss
  private sprayActive = false;
  private spraySrc: AudioBufferSourceNode | null = null;
  private sprayGain: GainNode | null = null;

  private ensure(): { ctx: AudioContext; out: GainNode } | null {
    if (this.volume <= 0.001) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.ctx || !this.masterGain) return null;
    return { ctx: this.ctx, out: this.masterGain };
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public getVolume() {
    return this.volume;
  }

  public setMuted(m: boolean) {
    this.setVolume(m ? 0 : 0.7);
  }

  public playFootstep(isMarble: boolean) {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'triangle';
    const baseFreq = isMarble ? 190 + Math.random() * 45 : 95 + Math.random() * 25;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.065);
    filter.type = 'lowpass';
    filter.frequency.value = isMarble ? 950 : 380;
    gain.gain.setValueAtTime(isMarble ? 0.08 : 0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playGunshot() {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.32);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.28);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    noise.connect(bp);
    bp.connect(gain);
    gain.connect(out);
    noise.start(now);

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    sGain.gain.setValueAtTime(0.38, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    sub.connect(sGain);
    sGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.17);
  }

  public playKnifeSlash() {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.14);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3400, now);
    hp.frequency.exponentialRampToValueAtTime(950, now + 0.13);
    hp.Q.value = 2.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(hp);
    hp.connect(g);
    g.connect(out);
    src.start(now);
  }

  public playCoinPickup() {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    [987.77, 1318.51].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);
      g.gain.setValueAtTime(0.14, now + idx * 0.065);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.24);
      osc.connect(g);
      g.connect(out);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.25);
    });
  }

  public playAlarmPullClick() {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playPowerDown() {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(600, now);
    filt.frequency.exponentialRampToValueAtTime(55, now + 0.85);
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.9);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(filt);
    filt.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  public playLightsSnapOn() {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.08);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playRoleReveal(role: 'innocent' | 'sheriff' | 'murderer') {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const chord =
      role === 'murderer'
        ? [110, 155.56, 207.65]
        : role === 'sheriff'
        ? [196, 293.66, 392.0]
        : [220, 277.18, 329.63];
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = role === 'murderer' ? 'sawtooth' : 'triangle';
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 700;
      osc.frequency.setValueAtTime(f, now + i * 0.04);
      g.gain.setValueAtTime(0.10, now + i * 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.connect(filt);
      filt.connect(g);
      g.connect(out);
      osc.start(now + i * 0.04);
      osc.stop(now + 1.0);
    });
  }

  public playElimination() {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.45);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  public playFireExtinguishedChime() {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    // Steam hiss + crisp relief confirmation tone
    const len = Math.floor(ctx.sampleRate * 0.35);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    src.connect(hp);
    hp.connect(g);
    g.connect(out);
    src.start(now);
  }

  /**
   * Realistic Corporate Office Fire Emergency Audio:
   * 1) Authentic NFPA-72 Temporal-3 high-rise klaxon horn (BEEP-BEEP-BEEP ... pause)
   * 2) Continuous deep roaring fire rumble + crisp crackle pops
   */
  public startFireEmergency() {
    if (this.fireActive) return;
    this.fireActive = true;
    this.sirenStep = 0;
    this.playAlarmPullClick();

    // 1. NFPA-72 Temporal-3 Office Fire Siren (8 steps of 500ms: ON, OFF, ON, OFF, ON, OFF, OFF, OFF)
    const triggerHornPulse = () => {
      if (!this.fireActive) return;
      const step = this.sirenStep % 8;
      this.sirenStep++;
      if (step === 0 || step === 2 || step === 4) {
        const audio = this.ensure();
        if (!audio) return;
        const { ctx, out } = audio;
        const now = ctx.currentTime;

        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 2150;
        filt.Q.value = 1.6;

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.14, now + 0.025);
        g.gain.setValueAtTime(0.14, now + 0.41);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.49);

        // Dual detuned industrial horn oscillators + lower harmonic body
        [2780, 2812, 928].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          osc.type = i === 2 ? 'sawtooth' : 'square';
          osc.frequency.setValueAtTime(freq, now);
          const og = ctx.createGain();
          og.gain.value = i === 2 ? 0.35 : 0.42;
          osc.connect(og);
          og.connect(filt);
          osc.start(now);
          osc.stop(now + 0.5);
        });

        filt.connect(g);
        g.connect(out);
      }
    };
    triggerHornPulse();
    this.sirenTimer = window.setInterval(triggerHornPulse, 500);

    // 2. Continuous Roaring Fire Rumble Loop (brown noise lowpass + flicker)
    const audio = this.ensure();
    if (audio) {
      const { ctx, out } = audio;
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.04 * white) / 1.04;
        data[i] = Math.max(-1, Math.min(1, lastOut * 4.5));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 390;

      const gain = ctx.createGain();
      gain.gain.value = 0.08;

      src.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      src.start();

      this.fireRoarSrc = src;
      this.fireRoarGain = gain;
    }

    // 3. Randomized Crisp Fire Crackle / Ember Pops
    this.crackleTimer = window.setInterval(() => {
      if (!this.fireActive) return;
      if (Math.random() > 0.65) return;
      const a = this.ensure();
      if (!a) return;
      const { ctx, out } = a;
      const now = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 0.035);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800 + Math.random() * 2600;
      bp.Q.value = 2.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.06 + Math.random() * 0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(now);
    }, 115);
  }

  /** Smoothly modulate fire roar loudness based on active fire intensity & proximity */
  public updateFireAudio(activeRatio: number, closestDist: number) {
    if (!this.fireActive || !this.fireRoarGain || !this.ctx) return;
    const prox = Math.max(0.28, Math.min(1.0, 1.15 - closestDist / 14));
    const targetGain = Math.min(0.46, (0.12 + activeRatio * 0.24) * prox);
    this.fireRoarGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.09);
  }

  public stopFireEmergency() {
    this.fireActive = false;
    if (this.sirenTimer !== null) {
      window.clearInterval(this.sirenTimer);
      this.sirenTimer = null;
    }
    if (this.crackleTimer !== null) {
      window.clearInterval(this.crackleTimer);
      this.crackleTimer = null;
    }
    if (this.fireRoarSrc) {
      try {
        this.fireRoarSrc.stop();
      } catch {
        // already stopped
      }
      this.fireRoarSrc.disconnect();
      this.fireRoarSrc = null;
    }
    if (this.fireRoarGain) {
      this.fireRoarGain.disconnect();
      this.fireRoarGain = null;
    }
    this.setExtinguisherSpraying(false);
  }

  /** Pressurized CO2 / Dry-Chemical Fire Extinguisher continuous spray sound */
  public setExtinguisherSpraying(on: boolean) {
    if (on === this.sprayActive) return;
    this.sprayActive = on;

    if (on) {
      const audio = this.ensure();
      if (!audio) {
        this.sprayActive = false;
        return;
      }
      const { ctx, out } = audio;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1650;
      bp.Q.value = 0.65;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.24, ctx.currentTime + 0.05);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      src.start();

      this.spraySrc = src;
      this.sprayGain = gain;
    } else {
      if (this.sprayGain && this.ctx) {
        const g = this.sprayGain;
        const s = this.spraySrc;
        g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
        window.setTimeout(() => {
          try {
            s?.stop();
            s?.disconnect();
            g.disconnect();
          } catch {
            // ignore
          }
        }, 120);
      }
      this.spraySrc = null;
      this.sprayGain = null;
    }
  }

  public startDiscoMusic() {
    if (this.discoTimer !== null) return;
    this.discoStep = 0;
    const bassNotes = [110, 110, 146.83, 130.81, 110, 110, 164.81, 146.83];
    const arpNotes = [440, 523.25, 659.25, 587.33, 440, 659.25, 783.99, 659.25];

    const stepTick = () => {
      const audio = this.ensure();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      const idx = this.discoStep % 8;

      if (this.discoStep % 2 === 0) {
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(135, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.14);
        kg.gain.setValueAtTime(0.18, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        kick.connect(kg);
        kg.connect(out);
        kick.start(now);
        kick.stop(now + 0.17);
      }

      const bass = ctx.createOscillator();
      const bg = ctx.createGain();
      const bf = ctx.createBiquadFilter();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(bassNotes[idx], now);
      bf.type = 'lowpass';
      bf.frequency.setValueAtTime(520, now);
      bf.frequency.exponentialRampToValueAtTime(180, now + 0.18);
      bg.gain.setValueAtTime(0.075, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      bass.connect(bf);
      bf.connect(bg);
      bg.connect(out);
      bass.start(now);
      bass.stop(now + 0.21);

      const arp = ctx.createOscillator();
      const ag = ctx.createGain();
      arp.type = 'triangle';
      arp.frequency.setValueAtTime(arpNotes[idx], now);
      ag.gain.setValueAtTime(0.045, now);
      ag.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      arp.connect(ag);
      ag.connect(out);
      arp.start(now);
      arp.stop(now + 0.17);

      this.discoStep++;
    };

    stepTick();
    this.discoTimer = window.setInterval(stepTick, 240);
  }

  public stopDiscoMusic() {
    if (this.discoTimer !== null) {
      window.clearInterval(this.discoTimer);
      this.discoTimer = null;
    }
  }

  public stopAllLoops() {
    this.stopDiscoMusic();
    this.stopFireEmergency();
  }
}

export const soundEngine = new SoundEngine();
