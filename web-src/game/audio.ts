// Ghorzun — audio procedural con WebAudio, sin archivos externos.
// Música chiptune tranquila de cueva (melodía pentatónica con onda
// triángulo/cuadrada + bajo suave), ambiente (viento, goteo con eco,
// crepitar de fuego, zumbido del generador según salas activas) y
// efectos (construir, demoler, comprar, vender, asignar, objetivo,
// alarma de incidente, recluta, clics).
// Arranca tras la primera interacción (política del navegador) y
// respeta los volúmenes/mute de Configuración en vivo.

export type SfxKind =
  | "click" | "build" | "upgrade" | "demolish" | "buy" | "sell"
  | "assign" | "unassign" | "objective" | "alarm" | "recruit"
  | "error" | "equip" | "potion" | "pause" | "resume" | "train";

export interface AudioSettings {
  music: number; // 0-100
  sfx: number; // 0-100
  ambience: number; // 0-100
  muted: boolean;
}

interface AmbienceLayers {
  fire: number; // 0..1 salas con fuego trabajando (forja/cocina)
  hum: number; // 0..1 generador trabajando
  water: number; // 0..1 destilería trabajando
}

class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambGain: GainNode | null = null;
  private settings: AudioSettings = { music: 55, sfx: 80, ambience: 60, muted: false };
  private layers: AmbienceLayers = { fire: 0, hum: 0, water: 0 };
  private nextStepTime = 0;
  private step = 0;
  private humGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private started = false;
  private battle = false;

  /** Crea el contexto tras un gesto del usuario. Idempotente. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
      return;
    }
    const AC = window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.connect(comp);
    this.musicGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    this.ambGain = ctx.createGain();
    this.musicGain.connect(this.master);
    this.sfxGain.connect(this.master);
    this.ambGain.connect(this.master);
    this.applySettings();

    this.startMusic();
    this.startAmbience();
    this.started = true;

    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.visibilityState === "hidden") {
        void this.ctx.suspend().catch(() => undefined);
      } else if (!this.settings.muted) {
        void this.ctx.resume().catch(() => undefined);
      }
    });
  }

  setSettings(s: AudioSettings) {
    this.settings = { ...s };
    this.applySettings();
    if (this.ctx && !s.muted && this.ctx.state === "suspended" &&
        document.visibilityState === "visible") {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  setLayers(layers: AmbienceLayers) {
    this.layers = layers;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.humGain?.gain.setTargetAtTime(layers.hum * 0.035, now, 0.8);
    this.waterGain?.gain.setTargetAtTime(layers.water * 0.05, now, 0.8);
  }

  /** Tema de invasión: más rápido y tenso mientras haya enemigo. */
  setBattle(on: boolean) {
    if (this.battle === on) return;
    this.battle = on;
    // Realinea el paso para que el cambio se note al instante.
    this.step = 0;
    if (this.ctx) this.nextStepTime = Math.min(this.nextStepTime, this.ctx.currentTime + 0.05);
  }

  get isBattle() {
    return this.battle;
  }

  /** Sonido de ataque único por tipo de enemigo; el nivel 2
   *  añade un golpe grave y el JEFE (nivel 3) rugido y tambores
   *  de guerra propios sobre el sonido de su tipo. */
  playEnemy(type: string, level: 1 | 2 | 3 = 1) {
    if (!this.ctx || !this.sfxGain || this.settings.muted || this.settings.sfx <= 0) return;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    const now = this.ctx.currentTime;
    const dest = this.sfxGain;
    switch (type) {
      case "rata":
        // Chillido agudo doble.
        this.tone(now, 2400, 0.09, "sine", 0.10, dest, 3400);
        this.tone(now + 0.11, 2600, 0.08, "sine", 0.08, dest, 1800);
        break;
      case "goblin":
        // Carcajada cuadrada descendente.
        [880, 740, 880, 620].forEach((f, i) =>
          this.tone(now + i * 0.07, f, 0.07, "square", 0.07, dest, f * 0.8));
        break;
      case "murcielago":
        // Barrido ultrasónico descendente + aleteo.
        this.tone(now, 4200, 0.22, "sine", 0.07, dest, 1600);
        this.noiseBurst(now + 0.05, 0.16, 0.06, "bandpass", 900, 400);
        break;
      case "troll":
        // Rugido grave con ruido.
        this.tone(now, 82, 0.55, "sawtooth", 0.22, dest, 55);
        this.tone(now + 0.05, 123, 0.45, "square", 0.10, dest, 73);
        this.noiseBurst(now, 0.5, 0.14, "lowpass", 500, 140);
        break;
      case "aranas":
        // Escarabajo de patitas: clics rápidos.
        for (let i = 0; i < 6; i++) {
          this.noiseBurst(now + i * 0.045, 0.03, 0.08, "highpass", 3800);
        }
        this.tone(now + 0.1, 1500, 0.12, "sine", 0.05, dest, 900);
        break;
      case "incendio":
        // Fogonazo: ruido que sube.
        this.noiseBurst(now, 0.6, 0.20, "bandpass", 300, 2400);
        this.noiseBurst(now + 0.15, 0.4, 0.12, "highpass", 2600);
        break;
      default:
        this.tone(now, 220, 0.2, "sawtooth", 0.10, dest, 160);
    }
    if (level === 2) {
      this.tone(now, 98, 0.28, "sine", 0.16, dest, 55);
      this.noiseBurst(now, 0.18, 0.08, "lowpass", 420, 160);
    } else if (level === 3) {
      // JEFE: rugido grave largo + tres tambores de guerra.
      this.tone(now, 65, 0.9, "sawtooth", 0.24, dest, 41);
      this.tone(now + 0.06, 98, 0.7, "square", 0.12, dest, 62);
      this.noiseBurst(now, 0.8, 0.16, "lowpass", 380, 110);
      [0, 0.22, 0.44].forEach((off) => {
        this.tone(now + off, 74, 0.24, "sine", 0.26, dest, 40);
        this.noiseBurst(now + off, 0.1, 0.1, "lowpass", 300, 120);
      });
    }
  }

  /** Sonido del ataque especial (cada 4º golpe), distinto por
   *  tipo y más grave/fuerte según el nivel; el JEFE suma tambor. */
  playEnemyAttack(type: string, level: 1 | 2 | 3 = 1) {
    if (!this.ctx || !this.sfxGain || this.settings.muted || this.settings.sfx <= 0) return;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    const now = this.ctx.currentTime;
    const dest = this.sfxGain;
    const deep = level === 3 ? 0.6 : level === 2 ? 0.8 : 1;
    switch (type) {
      case "incendio":
        this.noiseBurst(now, 0.7, 0.24, "bandpass", 400 * deep, 3200);
        this.noiseBurst(now + 0.12, 0.5, 0.14, "highpass", 2800);
        break;
      case "aranas":
        for (let i = 0; i < 10; i++) this.noiseBurst(now + i * 0.035, 0.03, 0.1, "highpass", 4200);
        this.tone(now + 0.05, 1100 * deep, 0.3, "sine", 0.08, dest, 500);
        break;
      case "rata":
        [0, 0.09, 0.18].forEach((off) =>
          this.tone(now + off, 2800 * deep, 0.07, "sine", 0.1, dest, 1900));
        break;
      case "goblin":
        [1320, 990, 1320, 1760].forEach((f, i) =>
          this.tone(now + i * 0.06, f * deep, 0.08, "square", 0.08, dest, f * 0.9));
        if (level === 3) this.noiseBurst(now + 0.1, 0.5, 0.26, "lowpass", 600, 90);
        break;
      case "murcielago":
        this.tone(now, 5200 * deep, 0.35, "sine", 0.09, dest, 1400);
        this.noiseBurst(now + 0.05, 0.25, 0.08, "bandpass", 1200, 500);
        break;
      case "troll":
        this.tone(now, 58 * deep + 20, 0.6, "sine", 0.3, dest, 36);
        this.noiseBurst(now, 0.45, 0.2, "lowpass", 420, 90);
        break;
      default:
        this.tone(now, 220 * deep, 0.25, "sawtooth", 0.12, dest, 140);
    }
    if (level === 3) {
      this.tone(now, 74, 0.3, "sine", 0.26, dest, 40);
      this.tone(now + 0.24, 74, 0.3, "sine", 0.22, dest, 40);
    }
  }

  private applySettings() {
    if (!this.ctx || !this.master || !this.musicGain || !this.sfxGain || !this.ambGain) return;
    const now = this.ctx.currentTime;
    const vol = (v: number, max: number) => Math.pow(v / 100, 1.6) * max;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : 0.9, now, 0.05);
    this.musicGain.gain.setTargetAtTime(vol(this.settings.music, 0.5), now, 0.08);
    this.sfxGain.gain.setTargetAtTime(vol(this.settings.sfx, 0.9), now, 0.05);
    this.ambGain.gain.setTargetAtTime(vol(this.settings.ambience, 0.8), now, 0.08);
  }

  // ---------------------------------------------------------- música
  // Loop de 4 compases a 76 BPM, La menor: Am – F – C – G.
  // Melodía pentatónica escasa (triángulo) con eco suave, arpegio
  // cuadrado muy bajo y bajo triángulo. Pensada para no cansar.

  private startMusic() {
    const ctx = this.ctx!;
    this.nextStepTime = ctx.currentTime + 0.1;
    this.step = 0;
    const calmDur = 60 / 76 / 2; // corcheas a 76 BPM
    const battleDur = 60 / 138 / 2; // invasión: 138 BPM, urgente
    const chords = [
      { bass: 110.0, arp: [220.0, 261.63, 329.63] }, // Am
      { bass: 87.31, arp: [174.61, 220.0, 261.63] }, // F
      { bass: 130.81, arp: [261.63, 329.63, 392.0] }, // C
      { bass: 98.0, arp: [196.0, 246.94, 293.66] }, // G
    ];
    // Melodía por corchea (32 pasos); 0 = silencio. Frecuencias Hz.
    const melody = [
      440.0, 0, 523.25, 0, 659.25, 0, 523.25, 0,
      440.0, 0, 349.23, 0, 440.0, 0, 0, 0,
      523.25, 0, 659.25, 0, 783.99, 0, 659.25, 0,
      587.33, 0, 493.88, 0, 440.0, 0, 0, 0,
    ];
    // Tema de invasión: Re menor, bajo martilleante en corcheas,
    // arpegio menor rápido y golpes de tambor de ruido.
    const battleChords = [
      { bass: 73.42, arp: [293.66, 349.23, 440.0] }, // Dm
      { bass: 73.42, arp: [293.66, 349.23, 466.16] }, // Dm/Bb
      { bass: 87.31, arp: [349.23, 440.0, 523.25] }, // F
      { bass: 65.41, arp: [261.63, 311.13, 392.0] }, // Cm (tensión)
    ];
    const battleMelody = [
      587.33, 0, 587.33, 698.46, 0, 587.33, 466.16, 0,
      587.33, 0, 587.33, 698.46, 880.0, 0, 698.46, 0,
      698.46, 0, 659.25, 587.33, 0, 523.25, 587.33, 0,
      466.16, 0, 440.0, 0, 587.33, 0, 0, 0,
    ];
    const tick = () => {
      if (!this.ctx || !this.musicGain) return;
      while (this.nextStepTime < ctx.currentTime + 0.35) {
        const battle = this.battle;
        const stepDur = battle ? battleDur : calmDur;
        const s = this.step % 32;
        const bar = Math.floor(s / 8);
        const chord = (battle ? battleChords : chords)[bar]!;
        const when = this.nextStepTime;
        if (battle) {
          // Bajo en cada corchea + tambor en los tiempos fuertes.
          this.tone(when, chord.bass, stepDur * 0.95, "sawtooth", 0.13, this.musicGain);
          if (s % 4 === 0) this.tone(when, 55, stepDur * 1.6, "sine", 0.30, this.musicGain, 38);
          if (s % 8 === 4) this.noiseBurstAt(when, 0.09, 0.10, "highpass", 1800, this.musicGain);
          const note = chord.arp[s % 3]!;
          this.tone(when, note, stepDur * 0.8, "square", 0.045, this.musicGain);
          const mel = battleMelody[s]!;
          if (mel > 0) this.tone(when, mel, stepDur * 1.1, "square", 0.075, this.musicGain);
        } else {
          // Bajo: raíz al inicio y quinta suave a mitad de compás.
          if (s % 8 === 0) this.tone(when, chord.bass, stepDur * 7, "triangle", 0.16, this.musicGain);
          if (s % 8 === 4) this.tone(when, chord.bass * 1.5, stepDur * 3, "triangle", 0.07, this.musicGain);
          // Arpegio cuadrado tenue en corcheas alternas.
          if (s % 2 === 0) {
            const note = chord.arp[(s / 2) % 3]!;
            this.tone(when, note, stepDur * 0.9, "square", 0.028, this.musicGain);
          }
          // Melodía principal con eco.
          const mel = melody[s]!;
          if (mel > 0) {
            this.tone(when, mel, stepDur * 1.8, "triangle", 0.14, this.musicGain);
            this.tone(when + stepDur * 0.75, mel, stepDur * 1.2, "triangle", 0.045, this.musicGain);
          }
        }
        this.nextStepTime += stepDur;
        this.step++;
      }
    };
    tick();
    window.setInterval(tick, 120);
  }

  // -------------------------------------------------------- ambiente
  // Viento de cueva (ruido filtrado con LFO), goteo con eco,
  // crepitar de fuego y capas según salas activas.

  private noiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      // Ruido marrón suave: viento sin aspereza.
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buf;
  }

  private startAmbience() {
    const ctx = this.ctx!;
    const amb = this.ambGain!;
    const noise = this.noiseBuffer();

    // Viento continuo.
    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "lowpass";
    windFilter.frequency.value = 320;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.14;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.06;
    lfo.connect(lfoGain);
    lfoGain.connect(windGain.gain);
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(amb);
    wind.start();
    lfo.start();

    // Zumbido del generador (ganancia según capa).
    const hum = ctx.createOscillator();
    hum.type = "sawtooth";
    hum.frequency.value = 55;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = "lowpass";
    humFilter.frequency.value = 220;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    hum.connect(humFilter);
    humFilter.connect(this.humGain);
    this.humGain.connect(amb);
    hum.start();

    // Agua de la destilería: ruido en banda alta, muy suave.
    const water = ctx.createBufferSource();
    water.buffer = noise;
    water.loop = true;
    water.playbackRate.value = 1.7;
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = "bandpass";
    waterFilter.frequency.value = 1400;
    waterFilter.Q.value = 0.6;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0;
    water.connect(waterFilter);
    waterFilter.connect(this.waterGain);
    this.waterGain.connect(amb);
    water.start();
    this.setLayers(this.layers);

    // Eventos aleatorios: goteo y crepitar.
    const schedule = () => {
      if (!this.ctx) return;
      const roll = Math.random();
      if (roll < 0.45) this.drip();
      if (this.layers.fire > 0 && Math.random() < 0.35 + this.layers.fire * 0.5) {
        this.crackle();
      }
      window.setTimeout(schedule, 900 + Math.random() * 2600);
    };
    window.setTimeout(schedule, 1200);
  }

  private drip() {
    const ctx = this.ctx!;
    const when = ctx.currentTime + Math.random() * 0.4;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.4 - 0.7;
    const out: AudioNode = pan ?? this.ambGain!;
    if (pan) pan.connect(this.ambGain!);
    // Gota: seno que cae de tono, con dos ecos de cueva.
    for (let echo = 0; echo < 3; echo++) {
      const t0 = when + echo * 0.34;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      const f = 900 + Math.random() * 500;
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 0.45, t0 + 0.09);
      const g = ctx.createGain();
      const peak = 0.12 / (echo + 1);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      osc.connect(g);
      g.connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    }
  }

  private crackle() {
    const ctx = this.ctx!;
    const bursts = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < bursts; i++) {
      const t0 = ctx.currentTime + Math.random() * 0.5;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer();
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 900 + Math.random() * 2200;
      filter.Q.value = 1.2;
      const g = ctx.createGain();
      const peak = (0.03 + Math.random() * 0.07) * (0.4 + this.layers.fire * 0.6);
      g.gain.setValueAtTime(peak, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03 + Math.random() * 0.05);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.ambGain!);
      src.start(t0, Math.random() * 1.5, 0.12);
    }
  }

  // ---------------------------------------------------------- efectos

  private tone(
    when: number, freq: number, dur: number,
    type: OscillatorType, peak: number, dest: GainNode,
    slideTo?: number,
  ) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  private noiseBurst(
    when: number, dur: number, peak: number,
    filterType: BiquadFilterType, freqFrom: number, freqTo?: number,
  ) {
    this.noiseBurstAt(when, dur, peak, filterType, freqFrom, this.sfxGain!, freqTo);
  }

  private noiseBurstAt(
    when: number, dur: number, peak: number,
    filterType: BiquadFilterType, freqFrom: number, dest: GainNode,
    freqTo?: number,
  ) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqFrom, when);
    if (freqTo) filter.frequency.exponentialRampToValueAtTime(freqTo, when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(when, Math.random(), dur + 0.05);
  }

  play(kind: SfxKind) {
    if (!this.ctx || !this.sfxGain || this.settings.muted || this.settings.sfx <= 0) return;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    const now = this.ctx.currentTime;
    const dest = this.sfxGain;
    switch (kind) {
      case "click":
        this.tone(now, 880, 0.06, "square", 0.05, dest, 660);
        break;
      case "build":
        // Pico en roca + golpe sordo + arpegio de logro.
        this.noiseBurst(now, 0.12, 0.25, "bandpass", 2400, 900);
        this.noiseBurst(now + 0.14, 0.12, 0.22, "bandpass", 2000, 800);
        this.tone(now + 0.26, 98, 0.25, "triangle", 0.3, dest, 65);
        [523.25, 659.25, 783.99].forEach((f, i) =>
          this.tone(now + 0.3 + i * 0.09, f, 0.22, "square", 0.09, dest));
        break;
      case "upgrade":
        [392, 523.25, 659.25, 1046.5].forEach((f, i) =>
          this.tone(now + i * 0.08, f, 0.24, "square", 0.09, dest));
        break;
      case "demolish":
        this.noiseBurst(now, 0.7, 0.4, "lowpass", 1600, 120);
        this.tone(now, 82, 0.6, "triangle", 0.35, dest, 41);
        this.noiseBurst(now + 0.18, 0.4, 0.2, "bandpass", 700, 200);
        break;
      case "buy":
        this.tone(now, 1318.5, 0.1, "square", 0.1, dest);
        this.tone(now + 0.09, 1760, 0.28, "square", 0.1, dest);
        break;
      case "sell":
        this.tone(now, 1760, 0.09, "square", 0.09, dest);
        this.tone(now + 0.08, 1318.5, 0.1, "square", 0.09, dest);
        this.tone(now + 0.16, 2093, 0.3, "square", 0.08, dest);
        break;
      case "assign":
        this.tone(now, 196, 0.14, "square", 0.12, dest, 262);
        this.tone(now + 0.1, 392, 0.16, "square", 0.09, dest);
        break;
      case "unassign":
        this.tone(now, 330, 0.14, "square", 0.08, dest, 220);
        break;
      case "objective":
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) =>
          this.tone(now + i * 0.11, f, 0.3, "square", 0.1, dest));
        break;
      case "alarm":
        for (let i = 0; i < 3; i++) {
          this.tone(now + i * 0.32, 740, 0.16, "square", 0.12, dest);
          this.tone(now + i * 0.32 + 0.16, 554, 0.16, "square", 0.12, dest);
        }
        break;
      case "recruit":
        [440, 554.37, 659.25, 880].forEach((f, i) =>
          this.tone(now + i * 0.1, f, 0.28, "triangle", 0.16, dest));
        break;
      case "error":
        this.tone(now, 160, 0.22, "sawtooth", 0.09, dest, 120);
        break;
      case "equip":
        this.noiseBurst(now, 0.08, 0.15, "highpass", 3000);
        this.tone(now + 0.05, 1046.5, 0.18, "square", 0.08, dest);
        break;
      case "potion":
        this.tone(now, 300, 0.3, "sine", 0.16, dest, 720);
        this.tone(now + 0.22, 523.25, 0.25, "triangle", 0.12, dest);
        break;
      case "pause":
        this.tone(now, 523.25, 0.12, "square", 0.07, dest, 392);
        break;
      case "resume":
        this.tone(now, 392, 0.12, "square", 0.07, dest, 523.25);
        break;
      case "train":
        // Subida de stat: arpegio rápido de power-up + brillo final.
        [392, 523.25, 659.25, 783.99].forEach((f, i) =>
          this.tone(now + i * 0.07, f, 0.18, "square", 0.09, dest));
        this.tone(now + 0.3, 1046.5, 0.32, "triangle", 0.14, dest);
        break;
    }
  }

  get isStarted() {
    return this.started;
  }
}

export const gameAudio = new GameAudio();
