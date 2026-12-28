/**
 * HENZIA — Real Recorded Italian Flat-Plane Crank V8 Supercar Audio Engine (Web Audio API)
 *
 * ZERO synthetic trombone/sawtooth oscillators!
 * Powered by 16 real 48 kHz studio-recorded, pitch-flattened, seamlessly looped Italian
 * high-revving flat-plane V8 Novitec exhaust samples (1,000–9,000 RPM, both on-throttle
 * and off-throttle deceleration layers — CC BY 3.0 Wikimedia Commons):
 *  - Equal-power multi-RPM crossfade matrix (zero pitch chipmunking, zero volume dips)
 *  - Equal-power on-throttle / off-throttle load blending (deep roar under load, snarling overrun off gas)
 *  - Ferrari 458 Valvetronic exhaust valve opening above 4,200 RPM (mellow cruise -> screaming Italian F1 wail)
 *  - 7-Speed F1-DCT upshift ignition-cut bark (55 ms torque cut + sharp exhaust crack)
 *  - Downshift auto-blip throttle bark + randomized lift-off exhaust overrun pops & crackles
 *  - Realistic dual-band rubber tire screech + high-speed aerodynamic wind rush + intake boost whoosh
 */

interface LoopDef {
  file: string;
  rpm: number;
  layer: 'on' | 'off';
}

interface ActiveLoop {
  rpm: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const LOOP_DEFS: LoopDef[] = [
  { file: 'on_1000.wav', rpm: 1000, layer: 'on' },
  { file: 'on_2000.wav', rpm: 2000, layer: 'on' },
  { file: 'on_3000.wav', rpm: 3000, layer: 'on' },
  { file: 'on_4000.wav', rpm: 4000, layer: 'on' },
  { file: 'on_5000.wav', rpm: 5000, layer: 'on' },
  { file: 'on_6000.wav', rpm: 6000, layer: 'on' },
  { file: 'on_7000.wav', rpm: 7000, layer: 'on' },
  { file: 'on_8000.wav', rpm: 8000, layer: 'on' },
  { file: 'off_2000.wav', rpm: 2000, layer: 'off' },
  { file: 'off_3000.wav', rpm: 3000, layer: 'off' },
  { file: 'off_4000.wav', rpm: 4000, layer: 'off' },
  { file: 'off_5000.wav', rpm: 5000, layer: 'off' },
  { file: 'off_6000.wav', rpm: 6000, layer: 'off' },
  { file: 'off_7000.wav', rpm: 7000, layer: 'off' },
  { file: 'off_8000.wav', rpm: 8000, layer: 'off' },
  { file: 'off_9000.wav', rpm: 9000, layer: 'off' },
];

const SAMPLE_BASE_URL = '/audio/ferrari_v8';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Equal-power crossfade weights between the two adjacent RPM samples (w1^2 + w2^2 = 1) */
function computeCrossfadeWeights(rpm: number, loops: ActiveLoop[]): number[] {
  const n = loops.length;
  const weights = new Array<number>(n).fill(0);
  if (n === 0) return weights;
  if (n === 1 || rpm <= loops[0].rpm) {
    weights[0] = 1;
    return weights;
  }
  if (rpm >= loops[n - 1].rpm) {
    weights[n - 1] = 1;
    return weights;
  }
  for (let i = 0; i < n - 1; i++) {
    const r0 = loops[i].rpm;
    const r1 = loops[i + 1].rpm;
    if (rpm >= r0 && rpm <= r1) {
      const t = (rpm - r0) / Math.max(1, r1 - r0);
      weights[i] = Math.cos(t * Math.PI * 0.5);
      weights[i + 1] = Math.sin(t * Math.PI * 0.5);
      return weights;
    }
  }
  weights[n - 1] = 1;
  return weights;
}

class HenziaAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineBusGain: GainNode | null = null;
  private cutGain: GainNode | null = null;
  private onLayerGain: GainNode | null = null;
  private offLayerGain: GainNode | null = null;
  private valveLowpass: BiquadFilterNode | null = null;
  private presencePeak: BiquadFilterNode | null = null;
  private lowWarmth: BiquadFilterNode | null = null;

  private onLoops: ActiveLoop[] = [];
  private offLoops: ActiveLoop[] = [];
  private samplesReady = false;
  private loadingSamples = false;

  // Auxiliary physical vehicle layers (tire screech, high-speed aero wind, intake/nitro whoosh)
  private driftGain: GainNode | null = null;
  private driftBandLow: BiquadFilterNode | null = null;
  private driftBandHigh: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;
  // Twin-turbine helicopter audio layer (warm low-pass 5-blade rotor slap + smooth turbine whine)
  private heliBusGain: GainNode | null = null;
  private heliBladeLfo: OscillatorNode | null = null;
  private heliBladeDepth: GainNode | null = null;
  private heliBladeFilter: BiquadFilterNode | null = null;
  private heliTurbineOsc: OscillatorNode | null = null;
  private heliTurbineGain: GainNode | null = null;
  private popCrackBuffer: AudioBuffer | null = null;
  private shiftBarkBuffer: AudioBuffer | null = null;
  // Real studio-recorded car crash, glass shatter & explosion AudioBuffers (ZERO synthetic oscillator crash slop!)
  private crashLightBuffer: AudioBuffer | null = null;
  private crashHeavyBuffer: AudioBuffer | null = null;
  private crashGlassBuffer: AudioBuffer | null = null;
  private explosionBuffer: AudioBuffer | null = null;
  // Real recorded car horn AudioBuffers + live tap/hold loop node!
  private hornSportBuffer: AudioBuffer | null = null;
  private hornDeepBuffer: AudioBuffer | null = null;
  private hornSource: AudioBufferSourceNode | null = null;
  private hornGain: GainNode | null = null;
  private hornActive = false;
  private hornStartedAt = 0;

  private started = false;
  private stopped = false;
  private muted = false;
  private masterVol = 0.72;

  // Dynamic drivetrain audio telemetry state
  private smoothLoad = 0.08;
  private prevThrottle = 0;
  private prevGear = 1;
  private lastPopTime = 0;
  private lastShiftTime = 0;
  private limiterPhase = 0;

  private getEffectiveMasterGain(): number {
    if (this.muted || this.stopped) return 0;
    return this.masterVol * 0.58;
  }

  public setVolume(v: number) {
    this.masterVol = clamp(v, 0, 1);
    this.muted = this.masterVol <= 0.001;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getEffectiveMasterGain(), this.ctx.currentTime, 0.05);
    }
  }

  public stop() {
    this.stopped = true;
    this.setHorn(false);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getEffectiveMasterGain(), this.ctx.currentTime, 0.05);
    }
  }

  public unlock() {
    this.stopped = false;
    if (this.started && this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(this.getEffectiveMasterGain(), this.ctx.currentTime, 0.06);
      }
      if (!this.samplesReady && !this.loadingSamples) {
        void this.loadRealV8Samples(this.ctx);
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master bus with gentle studio dynamics compressor (keeps idle rich & 9000 RPM scream punchy without clipping!)
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 12;
      compressor.ratio.value = 3.8;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = this.getEffectiveMasterGain();
      compressor.connect(master);
      master.connect(ctx.destination);
      this.masterGain = master;

      // Real V8 Exhaust Post-Processing Chain (Valvetronic exhaust EQ!)
      const lowWarmth = ctx.createBiquadFilter();
      lowWarmth.type = 'lowshelf';
      lowWarmth.frequency.value = 165;
      lowWarmth.gain.value = 2.6;

      const presencePeak = ctx.createBiquadFilter();
      presencePeak.type = 'peaking';
      presencePeak.frequency.value = 2350;
      presencePeak.Q.value = 1.15;
      presencePeak.gain.value = 1.0;

      const valveLowpass = ctx.createBiquadFilter();
      valveLowpass.type = 'lowpass';
      valveLowpass.frequency.value = 2800;
      valveLowpass.Q.value = 0.72;

      const cutGain = ctx.createGain();
      cutGain.gain.value = 1.0;

      const engineBusGain = ctx.createGain();
      engineBusGain.gain.value = 0.0001;

      const onLayerGain = ctx.createGain();
      onLayerGain.gain.value = 0.85;

      const offLayerGain = ctx.createGain();
      offLayerGain.gain.value = 0.15;

      onLayerGain.connect(lowWarmth);
      offLayerGain.connect(lowWarmth);
      lowWarmth.connect(presencePeak);
      presencePeak.connect(valveLowpass);
      valveLowpass.connect(cutGain);
      cutGain.connect(engineBusGain);
      engineBusGain.connect(compressor);

      this.lowWarmth = lowWarmth;
      this.presencePeak = presencePeak;
      this.valveLowpass = valveLowpass;
      this.cutGain = cutGain;
      this.engineBusGain = engineBusGain;
      this.onLayerGain = onLayerGain;
      this.offLayerGain = offLayerGain;

      // Pre-generate realistic pink noise buffer for tire rubber, high-speed wind & intake boost
      const sr = ctx.sampleRate;
      const noiseLen = sr * 2;
      const pinkBuf = ctx.createBuffer(1, noiseLen, sr);
      const pData = pinkBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < noiseLen; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.12;
        b6 = w * 0.115926;
      }

      // 1. Dual-Band Realistic Rubber Tire Screech (body rubber groan + upper sidewall chirp!)
      const driftSrc = ctx.createBufferSource();
      driftSrc.buffer = pinkBuf;
      driftSrc.loop = true;

      const driftBandLow = ctx.createBiquadFilter();
      driftBandLow.type = 'bandpass';
      driftBandLow.frequency.value = 880;
      driftBandLow.Q.value = 4.2;

      const driftBandHigh = ctx.createBiquadFilter();
      driftBandHigh.type = 'bandpass';
      driftBandHigh.frequency.value = 1980;
      driftBandHigh.Q.value = 7.5;

      const driftGain = ctx.createGain();
      driftGain.gain.value = 0;

      const driftHighGain = ctx.createGain();
      driftHighGain.gain.value = 0.62;

      driftSrc.connect(driftBandLow);
      driftSrc.connect(driftBandHigh);
      driftBandLow.connect(driftGain);
      driftBandHigh.connect(driftHighGain);
      driftHighGain.connect(driftGain);
      driftGain.connect(compressor);
      driftSrc.start();

      // 2. High-Speed Aerodynamic Wind Rush (subtle realistic cabin/road air above 90 km/h!)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = pinkBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 0.65;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(compressor);
      windSrc.start();

      // 3. Intake / Boost Whoosh (when Shift boost is engaged)
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = pinkBuf;
      nitroSrc.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 620;
      nitroFilter.Q.value = 1.6;
      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(nitroGain);
      nitroGain.connect(compressor);
      nitroSrc.start();

      // 4. Twin-Turbine AW101 Helicopter Rotor Blade-Slap ("wop-wop-wop") + Smooth Jet Turbine Whine!
      const heliBus = ctx.createGain();
      heliBus.gain.value = 0;
      heliBus.connect(compressor);

      // Warm low-frequency aerodynamic blade-slap noise sculpted through an LFO-modulated lowpass filter
      const heliNoise = ctx.createBufferSource();
      heliNoise.buffer = pinkBuf;
      heliNoise.loop = true;

      const heliBladeFilter = ctx.createBiquadFilter();
      heliBladeFilter.type = 'lowpass';
      heliBladeFilter.frequency.value = 140;
      heliBladeFilter.Q.value = 2.6;

      const heliBladeModGain = ctx.createGain();
      heliBladeModGain.gain.value = 0.52;

      const heliBladeLfo = ctx.createOscillator();
      heliBladeLfo.type = 'sine';
      heliBladeLfo.frequency.value = 8.5;

      const heliBladeDepth = ctx.createGain();
      heliBladeDepth.gain.value = 0.44;
      heliBladeLfo.connect(heliBladeDepth);
      heliBladeDepth.connect(heliBladeModGain.gain);

      heliNoise.connect(heliBladeFilter);
      heliBladeFilter.connect(heliBladeModGain);
      heliBladeModGain.connect(heliBus);
      heliNoise.start();
      heliBladeLfo.start();

      // Subtle high-tech twin-turbine whine (pure sine harmonic, smooth & quiet — zero harsh buzz!)
      const heliTurbineOsc = ctx.createOscillator();
      heliTurbineOsc.type = 'sine';
      heliTurbineOsc.frequency.value = 340;
      const heliTurbineFilter = ctx.createBiquadFilter();
      heliTurbineFilter.type = 'bandpass';
      heliTurbineFilter.frequency.value = 680;
      heliTurbineFilter.Q.value = 1.4;
      const heliTurbineGain = ctx.createGain();
      heliTurbineGain.gain.value = 0.032;
      heliTurbineOsc.connect(heliTurbineFilter);
      heliTurbineFilter.connect(heliTurbineGain);
      heliTurbineGain.connect(heliBus);
      heliTurbineOsc.start();

      // 5. Pre-built Exhaust Overrun Pop & F1-DCT Upshift Bark Impulse Buffers
      this.popCrackBuffer = this.buildExhaustPopBuffer(ctx, 0.085, 520, 0.014);
      this.shiftBarkBuffer = this.buildExhaustPopBuffer(ctx, 0.11, 340, 0.022);

      this.driftGain = driftGain;
      this.driftBandLow = driftBandLow;
      this.driftBandHigh = driftBandHigh;
      this.windGain = windGain;
      this.windFilter = windFilter;
      this.nitroGain = nitroGain;
      this.heliBusGain = heliBus;
      this.heliBladeLfo = heliBladeLfo;
      this.heliBladeDepth = heliBladeDepth;
      this.heliBladeFilter = heliBladeFilter;
      this.heliTurbineOsc = heliTurbineOsc;
      this.heliTurbineGain = heliTurbineGain;
      this.started = true;

      // Immediately fetch & decode all 16 real 48 kHz Flat-Plane V8 Novitec exhaust loops + real crash & explosion SFX!
      void this.loadRealV8Samples(ctx);
      void this.loadRealImpactSamples(ctx);
    } catch {
      // Ignore Web Audio restriction until user gesture
    }
  }

  /** Synthesizes a tight acoustic exhaust pressure-wave crack/pop impulse (bandlimited shock + woody pipe thump) */
  private buildExhaustPopBuffer(ctx: AudioContext, durationS: number, thumpHz: number, decayS: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.max(64, Math.round(sr * durationS));
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let lp1 = 0;
    let lp2 = 0;
    const c1 = 1 - Math.exp((-2 * Math.PI * 1550) / sr);
    const c2 = 1 - Math.exp((-2 * Math.PI * 420) / sr);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const attack = Math.min(1, i / (sr * 0.0022));
      const env = Math.exp(-t / decayS) * attack;
      const n = Math.random() * 2 - 1;
      lp1 += c1 * (n - lp1);
      lp2 += c2 * (n - lp2);
      const body = Math.sin(2 * Math.PI * thumpHz * t * Math.exp(-t * 14)) * Math.exp(-t / (decayS * 1.4));
      const snap = lp1 * 0.65 + lp2 * 0.95 + body * 0.55;
      d[i] = Math.tanh(snap * 2.2) * env;
    }
    return buf;
  }

  private async loadRealV8Samples(ctx: AudioContext) {
    if (this.loadingSamples || this.samplesReady) return;
    this.loadingSamples = true;
    try {
      const decoded = await Promise.all(
        LOOP_DEFS.map(async (def) => {
          const res = await fetch(`${SAMPLE_BASE_URL}/${def.file}`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const arr = await res.arrayBuffer();
          const buffer = await ctx.decodeAudioData(arr);
          return { def, buffer };
        })
      );

      if (!this.onLayerGain || !this.offLayerGain) return;

      const onArr: ActiveLoop[] = [];
      const offArr: ActiveLoop[] = [];

      for (const { def, buffer } of decoded) {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;

        const gain = ctx.createGain();
        gain.gain.value = 0;

        src.connect(gain);
        gain.connect(def.layer === 'on' ? this.onLayerGain : this.offLayerGain);
        // Stagger initial loop offsets slightly so adjacent crossfaded bands never phase-comb!
        src.start(0, Math.random() * Math.max(0.01, buffer.duration - 0.02));

        const entry: ActiveLoop = { rpm: def.rpm, source: src, gain };
        if (def.layer === 'on') onArr.push(entry);
        else offArr.push(entry);
      }

      onArr.sort((a, b) => a.rpm - b.rpm);
      offArr.sort((a, b) => a.rpm - b.rpm);

      this.onLoops = onArr;
      this.offLoops = offArr;
      this.samplesReady = true;
    } catch {
      this.loadingSamples = false;
    }
  }

  /** Fires a crisp acoustic exhaust pop or DCT shift crack at `delayS` seconds from now */
  private triggerExhaustPop(delayS: number, level: number, isShiftBark = false) {
    if (!this.ctx || !this.engineBusGain || this.muted || this.stopped) return;
    const buf = isShiftBark ? this.shiftBarkBuffer : this.popCrackBuffer;
    if (!buf) return;

    const now = this.ctx.currentTime + delayS;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    // Slight organic pitch variation per pop so crackles NEVER sound repetitive!
    src.playbackRate.value = isShiftBark ? 0.94 + Math.random() * 0.14 : 0.78 + Math.random() * 0.48;

    const g = this.ctx.createGain();
    g.gain.value = level;

    src.connect(g);
    g.connect(this.engineBusGain);
    src.start(now);
    src.onended = () => {
      try {
        src.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
  }

  /** Fires a realistic 55 ms Ferrari 458 F1-DCT ignition-cut upshift bark */
  public triggerUpshift(load: number) {
    if (!this.ctx || !this.cutGain || !this.samplesReady || this.muted || this.stopped) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShiftTime < 0.16) return;
    this.lastShiftTime = now;

    // Brief torque-cut dip in exhaust flow + punchy unburnt-fuel ignition-cut crack!
    const cutDepth = load > 0.35 ? 0.34 : 0.62;
    this.cutGain.gain.cancelScheduledValues(now);
    this.cutGain.gain.setValueAtTime(1.0, now);
    this.cutGain.gain.linearRampToValueAtTime(cutDepth, now + 0.012);
    this.cutGain.gain.setValueAtTime(cutDepth, now + 0.050);
    this.cutGain.gain.linearRampToValueAtTime(1.0, now + 0.088);

    if (load > 0.28) {
      this.triggerExhaustPop(0.022, 0.32 + load * 0.36, true);
    }
  }

  /** Fires a crisp Ferrari downshift rev-match bark */
  public triggerDownshift(rpm: number) {
    if (!this.ctx || !this.samplesReady || this.muted || this.stopped) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShiftTime < 0.14) return;
    this.lastShiftTime = now;

    if (rpm > 3200) {
      this.triggerExhaustPop(0.03, 0.24, false);
      this.triggerExhaustPop(0.11, 0.16, false);
    }
  }

  public update(
    rpm: number,
    throttle: number,
    driftIntensity: number,
    nitroActive: boolean,
    driving: boolean,
    gear = 1,
    speedKmh = 0,
    paused = false,
    listenerDistToCar = 0
  ) {
    if (!this.started || !this.ctx) return;
    if (this.stopped) return;
    if (paused) {
      if (this.engineBusGain) this.engineBusGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      if (this.driftGain) this.driftGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      if (this.nitroGain) this.nitroGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      if (this.heliBusGain) this.heliBusGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      return;
    }
    if (this.ctx.state === 'suspended' && (throttle > 0.05 || speedKmh > 1)) {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    const clampedRpm = clamp(rpm, 950, 9200);
    const normRpm = clamp((clampedRpm - 1000) / 8000, 0, 1);

    // Detect upshifts / downshifts automatically from gear changes
    if (driving && gear !== this.prevGear) {
      if (gear > this.prevGear && this.prevGear >= 1 && throttle > 0.2) {
        this.triggerUpshift(throttle);
      } else if (gear < this.prevGear && gear >= 1 && speedKmh > 28) {
        this.triggerDownshift(clampedRpm);
      }
      this.prevGear = gear;
    }

    // Detect clean lift-off after high-RPM acceleration -> authentic Ferrari Novitec exhaust overrun pops & burbles!
    if (
      driving &&
      this.prevThrottle > 0.45 &&
      throttle < 0.08 &&
      clampedRpm > 4400 &&
      now - this.lastPopTime > 0.75
    ) {
      this.lastPopTime = now;
      const popCount = clampedRpm > 6500 ? 4 : 2;
      for (let i = 0; i < popCount; i++) {
        const delay = 0.09 + i * (0.095 + Math.random() * 0.085);
        const lvl = (0.24 + normRpm * 0.18) * Math.pow(0.76, i);
        this.triggerExhaustPop(delay, lvl, false);
      }
    }
    this.prevThrottle = throttle;

    // Smooth engine load (0 = coasting/overrun off-throttle, 1 = wide-open throttle)
    const targetLoad = driving ? clamp(throttle * 0.92 + (nitroActive ? 0.2 : 0) + (clampedRpm < 1500 ? 0.65 : 0.04), 0.02, 1.0) : 0.65;
    this.smoothLoad += (targetLoad - this.smoothLoad) * 0.16;

    // 1. Update all 16 Real Recorded Flat-Plane V8 Loops (Equal-Power RPM + On/Off Load Crossfade!)
    if (this.samplesReady && this.engineBusGain && this.onLayerGain && this.offLayerGain && this.valveLowpass && this.presencePeak && this.lowWarmth) {
      const onW = computeCrossfadeWeights(clampedRpm, this.onLoops);
      const offW = computeCrossfadeWeights(clampedRpm, this.offLoops);

      for (let i = 0; i < this.onLoops.length; i++) {
        const lp = this.onLoops[i];
        const w = onW[i];
        const rate = clamp(clampedRpm / lp.rpm, 0.55, 1.75);
        lp.source.playbackRate.setTargetAtTime(rate, now, 0.02);
        lp.gain.gain.setTargetAtTime(w, now, 0.025);
      }

      for (let i = 0; i < this.offLoops.length; i++) {
        const lp = this.offLoops[i];
        const w = offW[i];
        const rate = clamp(clampedRpm / lp.rpm, 0.55, 1.75);
        lp.source.playbackRate.setTargetAtTime(rate, now, 0.02);
        lp.gain.gain.setTargetAtTime(w, now, 0.025);
      }

      // Below 1,800 RPM always lean on the rich recorded on_1000 idle loop (off_2000 starts at 2,000 RPM)
      const idleBlend = clamp((clampedRpm - 1400) / 700, 0, 1);
      const effectiveLoad = 1.0 - idleBlend + idleBlend * this.smoothLoad;
      const onGain = Math.sin(effectiveLoad * Math.PI * 0.5);
      const offGain = Math.cos(effectiveLoad * Math.PI * 0.5) * 0.86;

      this.onLayerGain.gain.setTargetAtTime(onGain, now, 0.035);
      this.offLayerGain.gain.setTargetAtTime(offGain, now, 0.035);

      // Ferrari 458 Valvetronic Exhaust Valves: mellow warm bass at cruise, snapping WIDE OPEN > 4,000 RPM!
      const valveOpen = clamp((clampedRpm - 3400) / 2800 + throttle * 0.35, 0, 1);
      const targetCutoff = driving ? 2200 + valveOpen * 11800 : 1250;
      this.valveLowpass.frequency.setTargetAtTime(targetCutoff, now, 0.045);

      // Metallic flat-plane Italian shriek presence boost at high RPM (5,000–9,000 RPM!)
      const raspDb = driving ? -0.5 + Math.pow(normRpm, 1.4) * 4.8 + throttle * 1.4 : -2.0;
      this.presencePeak.gain.setTargetAtTime(raspDb, now, 0.05);
      this.lowWarmth.gain.setTargetAtTime(driving ? 3.2 - normRpm * 1.4 + throttle * 1.2 : 1.5, now, 0.05);

      // Soft-cut 9,000 RPM rev-limiter flutter (authentic rapid Ferrari redline bounce!)
      let limiterMul = 1.0;
      if (driving && clampedRpm > 8820 && throttle > 0.3) {
        this.limiterPhase += 0.55;
        limiterMul = Math.sin(this.limiterPhase * Math.PI) > -0.15 ? 1.0 : 0.42;
      } else {
        this.limiterPhase = 0;
      }

      // Dynamic volume curve: rich purring idle when parked -> thunderous exotic scream at 9,000 RPM WOT!
      // When walking on foot, engine purrs softly next to the Ferrari and fades smoothly with distance.
      const onFootAtten = driving ? 1.0 : clamp(1 - listenerDistToCar / 26, 0, 1);
      const targetBusVol = driving
        ? (0.34 + throttle * 0.28 + normRpm * 0.36 + (nitroActive ? 0.1 : 0)) * limiterMul
        : 0.12 * onFootAtten * onFootAtten;
      this.engineBusGain.gain.setTargetAtTime(targetBusVol, now, 0.045);
    }

    // 2. Dual-Band Realistic Tire Rubber Screech
    if (this.driftGain && this.driftBandLow && this.driftBandHigh) {
      const slip = driving ? clamp(driftIntensity, 0, 1) : 0;
      this.driftGain.gain.setTargetAtTime(slip * slip * 0.34, now, 0.035);
      this.driftBandLow.frequency.setTargetAtTime(780 + slip * 260, now, 0.05);
      this.driftBandHigh.frequency.setTargetAtTime(1750 + slip * 540, now, 0.05);
    }

    // 3. Speed-Dependent Aerodynamic Wind Rush (subtle above 85 km/h, immersive at 280+ km/h!)
    if (this.windGain && this.windFilter) {
      const windNorm = driving ? clamp((speedKmh - 80) / 240, 0, 1) : 0;
      this.windGain.gain.setTargetAtTime(windNorm * windNorm * 0.16, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(240 + windNorm * 620, now, 0.08);
    }

    // 4. Subtle Intake / Boost Roar
    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(driving && nitroActive ? 0.14 : 0, now, 0.06);
    }
  }

  /** Live AW101 twin-turbine + 5-blade rotor slap audio (spatial proximity when on foot, full cockpit weight when flying!) */
  public updateHelicopter(
    rotorRpm: number,
    collectiveLoad: number,
    speedKmh: number,
    listenerDist: number,
    paused = false
  ) {
    if (!this.started || !this.ctx || this.stopped || !this.heliBusGain) return;
    const now = this.ctx.currentTime;
    if (paused || rotorRpm < 0.02) {
      this.heliBusGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const distAtten = listenerDist <= 4 ? 1.0 : Math.max(0, 1 - (listenerDist - 4) / 72);
    const level = rotorRpm * (0.34 + collectiveLoad * 0.18 + Math.min(0.14, speedKmh / 1400)) * distAtten * distAtten;
    this.heliBusGain.gain.setTargetAtTime(level, now, 0.07);

    if (this.heliBladeLfo) {
      // 5-blade main rotor blade-pass frequency: 2.2 Hz spooling -> 13.8 Hz full flight!
      this.heliBladeLfo.frequency.setTargetAtTime(2.2 + rotorRpm * 11.6 + collectiveLoad * 1.4, now, 0.08);
    }
    if (this.heliBladeFilter) {
      this.heliBladeFilter.frequency.setTargetAtTime(95 + rotorRpm * 145 + collectiveLoad * 95, now, 0.08);
    }
    if (this.heliBladeDepth) {
      this.heliBladeDepth.gain.setTargetAtTime(0.32 + collectiveLoad * 0.20, now, 0.08);
    }
    if (this.heliTurbineOsc && this.heliTurbineGain) {
      this.heliTurbineOsc.frequency.setTargetAtTime(240 + rotorRpm * 660 + collectiveLoad * 85, now, 0.12);
      this.heliTurbineGain.gain.setTargetAtTime(0.018 + rotorRpm * 0.028, now, 0.10);
    }
  }

  /** Crisp mechanical Ferrari flush door-handle click + light hinge release */
  public playDoorOpen() {
    if (!this.ctx || !this.masterGain || this.muted || this.stopped) return;
    const now = this.ctx.currentTime;
    const sr = this.ctx.sampleRate;
    const len = Math.round(sr * 0.14);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // Sharp metallic unlatch click at t=0 + soft secondary mechanical detent at t=0.042s
      const c1 = Math.exp(-t / 0.008) * (Math.sin(2 * Math.PI * 1650 * t) * 0.45 + (Math.random() * 2 - 1) * 0.55);
      const t2 = t - 0.042;
      const c2 = t2 > 0 ? Math.exp(-t2 / 0.012) * (Math.sin(2 * Math.PI * 920 * t2) * 0.5 + (Math.random() * 2 - 1) * 0.35) : 0;
      d[i] = Math.tanh((c1 + c2 * 0.75) * 1.4) * 0.55;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1150;
    filt.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.value = 0.65;
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  /** Deep solid Italian supercar door-shut cabin thump + crisp latch engagement */
  public playDoorClose() {
    if (!this.ctx || !this.masterGain || this.muted || this.stopped) return;
    const now = this.ctx.currentTime;
    const sr = this.ctx.sampleRate;
    const len = Math.round(sr * 0.22);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let lp = 0;
    const cLp = 1 - Math.exp((-2 * Math.PI * 260) / sr);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      lp += cLp * (n - lp);
      // Solid low cabin pressure thump (92 Hz -> 48 Hz drop) + crisp striker latch snap
      const thump = Math.sin(2 * Math.PI * (92 - 42 * Math.min(1, t * 8)) * t) * Math.exp(-t / 0.045);
      const latch = Math.exp(-t / 0.007) * (Math.sin(2 * Math.PI * 780 * t) * 0.4 + n * 0.45);
      d[i] = Math.tanh((thump * 0.95 + lp * 1.1 + latch * 0.55) * 1.5) * 0.72;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = 0.85;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  /** Brief subtle V8 ignition flare when starting the Ferrari after closing the door */
  public playIgnitionBark() {
    if (!this.ctx || !this.engineBusGain || !this.samplesReady || this.muted || this.stopped) return;
    this.triggerExhaustPop(0.04, 0.22, true);
  }

  /** Loads real studio-recorded vehicle crash, glass shatter & explosion MP3 buffers (ZERO synthetic AI buzz!) */
  private async loadRealImpactSamples(ctx: AudioContext) {
    const fetchBuf = async (url: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        return await ctx.decodeAudioData(await res.arrayBuffer());
      } catch {
        return null;
      }
    };
    const [light, heavy, glass, exp, hornSport, hornDeep] = await Promise.all([
      fetchBuf('/audio/car_crash_light.mp3'),
      fetchBuf('/audio/car_crash_heavy.mp3'),
      fetchBuf('/audio/car_glass.mp3'),
      fetchBuf('/audio/explosion.mp3'),
      fetchBuf('/audio/car_horn.mp3'),
      fetchBuf('/audio/car_horn_deep.mp3'),
    ]);
    if (light) this.crashLightBuffer = light;
    if (heavy) this.crashHeavyBuffer = heavy;
    if (glass) this.crashGlassBuffer = glass;
    if (exp) this.explosionBuffer = exp;
    if (hornSport) this.hornSportBuffer = hornSport;
    if (hornDeep) this.hornDeepBuffer = hornDeep;
  }

  /**
   * Real recorded car horn (`H` key): supports BOTH short tap ("BEEP!") and continuous hold ("BEEEEEP!")!
   * Uses steady-state sustain loop region inside the recorded horn sample with crisp 15ms attack & 70ms release.
   */
  public setHorn(active: boolean, deepTone = false) {
    if (!this.ctx || !this.masterGain || this.muted || this.stopped) {
      active = false;
    }
    if (active === this.hornActive) return;

    const ctx = this.ctx;
    if (!ctx || !this.masterGain) {
      this.hornActive = false;
      return;
    }

    const now = ctx.currentTime;

    if (active) {
      const buf = deepTone ? (this.hornDeepBuffer ?? this.hornSportBuffer) : (this.hornSportBuffer ?? this.hornDeepBuffer);
      if (!buf) return;
      // Stop any previous fading tail cleanly
      if (this.hornSource) {
        try {
          this.hornSource.stop(now + 0.01);
        } catch {
          // ignore
        }
        this.hornSource = null;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = deepTone ? 0.94 : 1.06;
      // Loop smoothly across the steady middle tone of the real recorded horn so holding H sustains cleanly!
      if (buf.duration > 0.35) {
        src.loop = true;
        src.loopStart = Math.min(0.14, buf.duration * 0.22);
        src.loopEnd = Math.max(src.loopStart + 0.14, buf.duration * 0.72);
      }

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.72, now + 0.016);

      src.connect(g);
      g.connect(this.masterGain);
      src.start(now, Math.min(0.04, buf.duration * 0.05));

      this.hornSource = src;
      this.hornGain = g;
      this.hornActive = true;
      this.hornStartedAt = now;
    } else {
      this.hornActive = false;
      const src = this.hornSource;
      const g = this.hornGain;
      this.hornSource = null;
      this.hornGain = null;
      if (src && g) {
        // Ensure even an instant short tap on H sounds like a crisp 135ms honk before smooth 75ms release!
        const minHonkEnd = Math.max(now, this.hornStartedAt + 0.135);
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(Math.max(0.001, g.gain.value), now);
        g.gain.setValueAtTime(0.72, minHonkEnd);
        g.gain.exponentialRampToValueAtTime(0.001, minHonkEnd + 0.075);
        try {
          src.stop(minHonkEnd + 0.085);
        } catch {
          // ignore
        }
      }
    }
  }

  /** Real studio-recorded metallic vehicle-to-vehicle crash impact + glass shatter at high impact! */
  public playCarCrash(intensity = 0.7) {
    if (!this.ctx || !this.masterGain || this.muted || this.stopped) return;
    const lvl = clamp(intensity, 0.18, 1.0);
    const now = this.ctx.currentTime;

    const primaryBuf = lvl > 0.58 ? (this.crashHeavyBuffer ?? this.crashLightBuffer) : (this.crashLightBuffer ?? this.crashHeavyBuffer);
    if (primaryBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = primaryBuf;
      src.playbackRate.value = 0.90 + Math.random() * 0.22;
      const g = this.ctx.createGain();
      g.gain.value = 0.36 + lvl * 0.62;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(now);
      // Add subtle real glass crunch on hard high-speed crashes (> 62% intensity)
      if (lvl > 0.62 && this.crashGlassBuffer) {
        const gSrc = this.ctx.createBufferSource();
        gSrc.buffer = this.crashGlassBuffer;
        gSrc.playbackRate.value = 0.94 + Math.random() * 0.16;
        const gg = this.ctx.createGain();
        gg.gain.value = (lvl - 0.5) * 0.55;
        gSrc.connect(gg);
        gg.connect(this.masterGain);
        gSrc.start(now + 0.03);
      }
    }
  }

  /** Real studio-recorded cinematic helicopter explosion with debris! */
  public playExplosion() {
    if (!this.ctx || !this.masterGain || this.muted || this.stopped) return;
    const now = this.ctx.currentTime;
    const buf = this.explosionBuffer ?? this.crashHeavyBuffer;
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.92 + Math.random() * 0.12;
      const g = this.ctx.createGain();
      g.gain.value = 1.05;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(now);
    }
  }

  public playCheckpointChime() {
    if (!this.ctx || !this.masterGain || this.muted || this.stopped) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.26);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.28);
    });
  }
}

export const henziaAudio = new HenziaAudioEngine();
