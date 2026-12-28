/**
 * HENZIA — Procedural V10 Supercar Engine, Tire Drift Screech, Nitro & Coastal Ambience (Web Audio API)
 * Zero audio file bloat, instant response to RPM, throttle load, gear shifts, and lateral slip!
 */

class HenziaAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private driftGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private started = false;
  private muted = false;
  private masterVol = 0.7;

  public setVolume(v: number) {
    this.masterVol = Math.max(0, Math.min(1, v));
    this.muted = this.masterVol <= 0.001;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol * 0.42, this.ctx.currentTime, 0.05);
    }
  }

  public stop() {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  public unlock() {
    if (this.started) {
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.34;
      master.connect(ctx.destination);
      this.masterGain = master;

      // V10 multi-harmonic engine synth
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      filter.Q.value = 2.6;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.14;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 54;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 108;

      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.value = 27;

      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.45;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.65;

      osc1.connect(filter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      sub.connect(subGain);
      subGain.connect(filter);
      filter.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();
      sub.start();

      // Shared white-noise buffer for tire screech & nitro jet
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

      const driftSrc = ctx.createBufferSource();
      driftSrc.buffer = noiseBuf;
      driftSrc.loop = true;
      const driftBand = ctx.createBiquadFilter();
      driftBand.type = 'bandpass';
      driftBand.frequency.value = 1480;
      driftBand.Q.value = 6.5;
      const dGain = ctx.createGain();
      dGain.gain.value = 0;
      driftSrc.connect(driftBand);
      driftBand.connect(dGain);
      dGain.connect(master);
      driftSrc.start();

      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 520;
      nitroFilter.Q.value = 1.4;
      const nGain = ctx.createGain();
      nGain.gain.value = 0;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(nGain);
      nGain.connect(master);
      nitroSrc.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.subOsc = sub;
      this.engineFilter = filter;
      this.engineGain = engGain;
      this.driftGain = dGain;
      this.nitroGain = nGain;
      this.started = true;
    } catch {
      // Ignore Web Audio restriction until next gesture
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.05);
    }
  }

  public update(rpm: number, throttle: number, driftIntensity: number, nitroActive: boolean, driving: boolean) {
    if (!this.started || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.subOsc || !this.engineFilter || !this.engineGain || !this.driftGain || !this.nitroGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const normRpm = Math.max(0, Math.min(1, (rpm - 900) / 7600));
    const baseHz = 42 + normRpm * 168 + (nitroActive ? 22 : 0);

    this.engineOsc1.frequency.setTargetAtTime(baseHz, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseHz * 1.98, now, 0.04);
    this.subOsc.frequency.setTargetAtTime(baseHz * 0.5, now, 0.04);

    const cutoff = driving ? 220 + normRpm * 1450 + throttle * 520 + (nitroActive ? 550 : 0) : 140;
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.05);

    const targetEngVol = driving ? 0.11 + throttle * 0.13 + normRpm * 0.12 : 0.035;
    this.engineGain.gain.setTargetAtTime(targetEngVol, now, 0.06);

    this.driftGain.gain.setTargetAtTime(driving ? Math.min(0.24, driftIntensity * 0.24) : 0, now, 0.04);
    this.nitroGain.gain.setTargetAtTime(driving && nitroActive ? 0.28 : 0, now, 0.06);
  }

  public playCheckpointChime() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.3);
    });
  }
}

export const henziaAudio = new HenziaAudioEngine();
