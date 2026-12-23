// Ghorzun — audio procedural con WebAudio, sin archivos externos.
// Música de cueva rehecha (2026-12-21): 8 compases Am9–Fmaj7–
// Cmaj7–G6–Am9–Em7–Fmaj7–E7 a 72 BPM con melodía pentatónica,
// colchón armónico, bajo raíz/quinta y eco de caverna; invasión
// en Re menor a 132 BPM con tambores. Ambiente suave (viento,
// goteo con eco, crepitar, zumbido según salas) equilibrado con
// la música, y efectos con golpes de combate por equipo.
// Arranca tras la primera interacción (política del navegador) y
// respeta los volúmenes/mute de Configuración en vivo.

export type SfxKind =
  | "click" | "build" | "upgrade" | "demolish" | "buy" | "sell"
  | "assign" | "unassign" | "objective" | "alarm" | "recruit"
  | "error" | "equip" | "potion" | "pause" | "resume" | "train"
  | "down" | "revive";

export type OrcHitKind = "hacha" | "magia" | "patada" | "grito" | "puno";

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
  private melodyEcho: DelayNode | null = null;
  private lastHitAt = new Map<string, number>();
  private hitTimes: number[] = [];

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
    this.humGain?.gain.setTargetAtTime(layers.hum * 0.018, now, 0.8);
    this.waterGain?.gain.setTargetAtTime(layers.water * 0.028, now, 0.8);
  }

  /** Tema de invasión: más rápido y tenso mientras haya enemigo. */
  setBattle(on: boolean) {
    if (this.battle === on) return;
    this.battle = on;
    // v0.410 (audio-design): ducking — en batalla la música
    // y el ambiente bajan para que golpes y alarmas se oigan
    // sin subir el volumen general; al terminar vuelven.
    this.applySettings();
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
      case "saqueador":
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
      case "escorpion":
        // Clics de pinza de cristal: chasquidos agudos.
        for (let i = 0; i < 4; i++) {
          this.noiseBurst(now + i * 0.09, 0.04, 0.12, "highpass", 5200);
          this.tone(now + i * 0.09, 3100, 0.05, "sine", 0.05, dest, 2100);
        }
        break;
      case "babosa":
        // Burbujeo ácido grave y húmedo.
        [180, 140, 210, 120].forEach((f, i) =>
          this.tone(now + i * 0.13, f, 0.16, "sine", 0.14, dest, f * 0.6));
        this.noiseBurst(now, 0.5, 0.07, "lowpass", 700, 240);
        break;
      case "espectro":
        // Lamento espectral que sube y se apaga.
        this.tone(now, 620, 0.7, "sine", 0.12, dest, 1180);
        this.tone(now + 0.08, 930, 0.6, "triangle", 0.07, dest, 470);
        this.noiseBurst(now, 0.6, 0.05, "bandpass", 1600, 700);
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
      case "saqueador":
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
      case "escorpion":
        for (let i = 0; i < 6; i++) this.noiseBurst(now + i * 0.05, 0.04, 0.14, "highpass", 5600);
        this.tone(now + 0.1, 2600 * deep, 0.3, "sine", 0.09, dest, 1200);
        break;
      case "babosa":
        this.noiseBurst(now, 0.6, 0.18, "bandpass", 500 * deep, 1800);
        [220, 160, 260].forEach((f, i) =>
          this.tone(now + i * 0.12, f * deep, 0.18, "sine", 0.13, dest, f * 0.5));
        break;
      case "espectro":
        this.tone(now, 880 * deep, 0.8, "sine", 0.14, dest, 320);
        this.tone(now + 0.05, 1320 * deep, 0.6, "triangle", 0.07, dest, 520);
        this.noiseBurst(now, 0.7, 0.08, "bandpass", 2200, 600);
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
    const duck = this.battle ? 0.5 : 1;
    this.musicGain.gain.setTargetAtTime(vol(this.settings.music, 0.42) * duck, now, 0.25);
    this.sfxGain.gain.setTargetAtTime(vol(this.settings.sfx, 0.9), now, 0.05);
    this.ambGain.gain.setTargetAtTime(vol(this.settings.ambience, 0.8) * (this.battle ? 0.6 : 1), now, 0.25);
  }

  // ---------------------------------------------------------- música
  // Loop de 4 compases a 76 BPM, La menor: Am – F – C – G.
  // Melodía pentatónica escasa (triángulo) con eco suave, arpegio
  // cuadrado muy bajo y bajo triángulo. Pensada para no cansar.

  private startMusic() {
    const ctx = this.ctx!;
    this.nextStepTime = ctx.currentTime + 0.1;
    this.step = 0;
    // Eco de cueva para la melodía: retardo de corchea con
    // puntillo, realimentación suave y paso bajo para que las
    // repeticiones se oscurezcan como en una caverna.
    const echo = ctx.createDelay(2);
    echo.delayTime.value = 0.625;
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = "lowpass";
    echoFilter.frequency.value = 1700;
    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.30;
    const echoWet = ctx.createGain();
    echoWet.gain.value = 0.20;
    echo.connect(echoFilter);
    echoFilter.connect(echoGain);
    echoGain.connect(echo);
    echoFilter.connect(echoWet);
    echoWet.connect(this.musicGain!);
    this.melodyEcho = echo;

    const f = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
    const calmDur = 60 / 72 / 2; // corcheas a 72 BPM
    const battleDur = 60 / 132 / 2; // invasión: 132 BPM, urgente
    // 8 compases de cueva tranquila (64 corcheas, ~27 s): Am9 –
    // Fmaj7 – Cmaj7 – G6 – Am9 – Em7 – Fmaj7 – E7, con melodía
    // pentatónica de pregunta/respuesta sobre notas del acorde,
    // colchón de triángulos con ataque lento, bajo raíz/quinta y
    // arpegio muy suave. Sin ondas cuadradas ásperas ni saltos
    // disonantes: el bucle no se nota porque la frase resuelve.
    const chords = [
      { bass: 45, pad: [52, 55, 59], arp: [57, 60, 64, 67] }, // Am9
      { bass: 41, pad: [57, 60, 64], arp: [53, 57, 60, 64] }, // Fmaj7
      { bass: 48, pad: [52, 55, 59], arp: [60, 64, 67, 71] }, // Cmaj7
      { bass: 43, pad: [59, 62, 64], arp: [55, 59, 62, 64] }, // G6
      { bass: 45, pad: [52, 55, 59], arp: [57, 60, 64, 71] }, // Am9
      { bass: 40, pad: [55, 59, 62], arp: [52, 55, 59, 62] }, // Em7
      { bass: 41, pad: [57, 60, 64], arp: [53, 57, 60, 65] }, // Fmaj7
      { bass: 40, pad: [56, 59, 62], arp: [52, 56, 59, 62] }, // E7
    ];
    const melody = [
      76, 0, 72, 0, 71, 0, 69, 0,
      69, 0, 72, 0, 76, 0, 74, 0,
      76, 0, 79, 0, 76, 0, 74, 0,
      74, 0, 71, 0, 74, 0, 0, 0,
      76, 0, 79, 0, 81, 0, 79, 0,
      76, 0, 74, 0, 71, 0, 67, 0,
      69, 0, 72, 0, 77, 0, 76, 0,
      74, 0, 71, 0, 68, 0, 0, 0,
    ];
    // Invasión: Re menor tenso pero musical (Dm – Dm – Bb – A7 –
    // Dm – Gm – Bb – A7), bajo en corcheas, tambores de guerra y
    // melodía corta en cuadrada suave. El A7 crea la tensión que
    // resuelve al Dm, sin disonancias sueltas.
    const battleChords = [
      { bass: 38, arp: [62, 65, 69] }, // Dm
      { bass: 38, arp: [62, 65, 69] }, // Dm
      { bass: 46, arp: [62, 65, 70] }, // Bb
      { bass: 45, arp: [61, 64, 69] }, // A7
      { bass: 38, arp: [62, 65, 69] }, // Dm
      { bass: 43, arp: [62, 67, 70] }, // Gm
      { bass: 46, arp: [62, 65, 70] }, // Bb
      { bass: 45, arp: [61, 64, 69] }, // A7
    ];
    const battleMelody = [
      74, 0, 77, 74, 0, 69, 0, 0,
      74, 0, 77, 81, 0, 79, 77, 0,
      77, 0, 74, 0, 70, 0, 74, 0,
      73, 0, 76, 0, 69, 0, 0, 0,
      74, 0, 77, 74, 0, 69, 0, 0,
      79, 0, 77, 74, 0, 70, 0, 0,
      77, 0, 74, 0, 70, 0, 74, 0,
      73, 0, 76, 73, 69, 0, 0, 0,
    ];
    const tick = () => {
      if (!this.ctx || !this.musicGain) return;
      while (this.nextStepTime < ctx.currentTime + 0.35) {
        const battle = this.battle;
        const stepDur = battle ? battleDur : calmDur;
        const s = this.step % 64;
        const bar = Math.floor(s / 8);
        const inBar = s % 8;
        const when = this.nextStepTime;
        if (battle) {
          const chord = battleChords[bar]!;
          // Bajo martilleante + tambores en los tiempos.
          this.tone(when, f(chord.bass), stepDur * 0.92, "sawtooth", 0.055, this.musicGain);
          this.tone(when, f(chord.bass + 12), stepDur * 0.5, "triangle", 0.05, this.musicGain);
          if (inBar === 0 || inBar === 4) {
            this.tone(when, 118, stepDur * 1.5, "sine", 0.22, this.musicGain, 44);
          }
          if (inBar === 2 || inBar === 6) {
            this.noiseBurstAt(when, 0.09, 0.065, "bandpass", 1900, this.musicGain, 900);
          }
          if (inBar % 2 === 1) {
            this.noiseBurstAt(when, 0.04, 0.014, "highpass", 6500, this.musicGain);
          }
          const arpNote = chord.arp[[0, 1, 2, 1][Math.floor(inBar / 2)]!]!;
          if (inBar % 2 === 0) {
            this.tone(when, f(arpNote), stepDur * 0.85, "square", 0.016, this.musicGain);
          }
          const mel = battleMelody[s]!;
          if (mel > 0) {
            this.tone(when, f(mel), stepDur * 1.15, "square", 0.038, this.musicGain);
          }
        } else {
          const chord = chords[bar]!;
          // Colchón al inicio del compás, ataque lento.
          if (inBar === 0) {
            for (const note of chord.pad) {
              this.padTone(when, f(note), stepDur * 8.4, 0.030, this.musicGain);
            }
          }
          // Bajo: raíz larga y quinta suave a mitad de compás.
          if (inBar === 0) {
            this.tone(when, f(chord.bass), stepDur * 3.6, "triangle", 0.13, this.musicGain);
          }
          if (inBar === 4) {
            this.tone(when, f(chord.bass + 7), stepDur * 2.6, "triangle", 0.06, this.musicGain);
          }
          if (inBar === 6) {
            this.tone(when, f(chord.bass + 12), stepDur * 1.6, "triangle", 0.035, this.musicGain);
          }
          // Arpegio tenue en corcheas pares.
          if (inBar % 2 === 0) {
            const arpNote = chord.arp[[0, 2, 1, 3][Math.floor(inBar / 2)]!]!;
            this.tone(when, f(arpNote), stepDur * 1.7, "triangle", 0.020, this.musicGain);
          }
          // Melodía con eco de cueva y brillo de octava.
          const mel = melody[s]!;
          if (mel > 0) {
            this.tone(when, f(mel), stepDur * 1.9, "triangle", 0.105, this.musicGain, undefined, this.melodyEcho ?? undefined);
            this.tone(when, f(mel + 12), stepDur * 1.2, "sine", 0.018, this.musicGain);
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
    windFilter.frequency.value = 240;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.07;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.025;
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
      if (roll < 0.30) this.drip();
      if (this.layers.fire > 0 && Math.random() < 0.35 + this.layers.fire * 0.5) {
        this.crackle();
      }
      window.setTimeout(schedule, 1400 + Math.random() * 3400);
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
      const peak = 0.07 / (echo + 1);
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
      const peak = (0.018 + Math.random() * 0.04) * (0.4 + this.layers.fire * 0.6);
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
    slideTo?: number, echoSend?: AudioNode,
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
    if (echoSend) g.connect(echoSend);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  /** Colchón armónico: triángulo con ataque y caída lentos. */
  private padTone(when: number, freq: number, dur: number, peak: number, dest: GainNode) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, when);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + dur * 0.28);
    g.gain.setValueAtTime(peak, when + dur * 0.62);
    g.gain.linearRampToValueAtTime(0, when + dur);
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

  /** Volumen de golpe según cuántos suenan a la vez: con varios
   *  orcos peleando cada golpe se oye claro sin saturar. */
  private hitGain(now: number): number {
    this.hitTimes = this.hitTimes.filter((t) => now - t < 0.25);
    this.hitTimes.push(now);
    return 1 / Math.sqrt(Math.min(6, this.hitTimes.length));
  }

  private hitReady(key: string, now: number, gapSec: number): boolean {
    const last = this.lastHitAt.get(key) ?? -Infinity;
    if (now - last < gapSec) return false;
    this.lastHitAt.set(key, now);
    return true;
  }

  /** Golpe de un orco al enemigo, según su equipo. Se llama al
   *  aparecer el daño flotante (combatFx), sincronizado con la
   *  animación de ataque. */
  playOrcHit(kind: OrcHitKind) {
    if (!this.ctx || !this.sfxGain || this.settings.muted || this.settings.sfx <= 0) return;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    const now = this.ctx.currentTime;
    if (!this.hitReady(`orc-${kind}`, now, 0.055)) return;
    const dest = this.sfxGain;
    const g = this.hitGain(now);
    const vary = 0.92 + Math.random() * 0.16;
    switch (kind) {
      case "hacha":
        // Tajo: silbido de acero que cae + impacto carnoso.
        this.noiseBurst(now, 0.14, 0.16 * g, "bandpass", 3200 * vary, 700);
        this.tone(now + 0.05, 190 * vary, 0.16, "sine", 0.26 * g, dest, 68);
        this.noiseBurst(now + 0.05, 0.10, 0.14 * g, "lowpass", 900, 220);
        break;
      case "magia":
        // Rayo arcano: barrido descendente con chispa.
        this.tone(now, 1500 * vary, 0.20, "sawtooth", 0.075 * g, dest, 320);
        this.tone(now, 2250 * vary, 0.14, "sine", 0.09 * g, dest, 640);
        this.noiseBurst(now + 0.08, 0.12, 0.10 * g, "bandpass", 2400, 900);
        break;
      case "patada":
        // Patada: whoosh + golpe sordo de bota.
        this.noiseBurst(now, 0.11, 0.10 * g, "bandpass", 900 * vary, 2400);
        this.tone(now + 0.06, 150 * vary, 0.18, "sine", 0.30 * g, dest, 52);
        break;
      case "grito":
        // Grito de guerra: dos sierras desafinadas que suben.
        this.tone(now, 196 * vary, 0.26, "sawtooth", 0.085 * g, dest, 294 * vary);
        this.tone(now, 207 * vary, 0.26, "sawtooth", 0.07 * g, dest, 311 * vary);
        this.noiseBurst(now, 0.22, 0.05 * g, "bandpass", 1100, 1600);
        break;
      default:
        // Puñetazo: impacto seco y grave.
        this.tone(now, 165 * vary, 0.15, "sine", 0.28 * g, dest, 58);
        this.noiseBurst(now, 0.07, 0.16 * g, "bandpass", 1400 * vary, 500);
    }
  }

  /** Golpe del enemigo a un orco defensor (enemyFx): más grave y
   *  áspero que los golpes de los orcos, para distinguirlo. */
  playEnemyHit() {
    if (!this.ctx || !this.sfxGain || this.settings.muted || this.settings.sfx <= 0) return;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    const now = this.ctx.currentTime;
    if (!this.hitReady("enemy", now, 0.08)) return;
    const dest = this.sfxGain;
    const g = this.hitGain(now);
    const vary = 0.9 + Math.random() * 0.2;
    this.tone(now, 110 * vary, 0.22, "sine", 0.32 * g, dest, 42);
    this.noiseBurst(now, 0.16, 0.18 * g, "lowpass", 1100, 180);
    this.noiseBurst(now + 0.02, 0.10, 0.09 * g, "bandpass", 2600 * vary, 1200);
  }

  play(kind: SfxKind) {
    if (!this.ctx || !this.sfxGain || this.settings.muted || this.settings.sfx <= 0) return;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    const now = this.ctx.currentTime;
    // v0.410 (audio-design): tope de repetición por efecto
    // (sin ametralladora de clics al tocar rápido) y
    // variación de tono ±4% en los efectos cortos para que
    // no suenen idénticos en bucle.
    if (!this.hitReady(`sfx-${kind}`, now, kind === "click" ? 0.045 : 0.09)) return;
    const vary = 0.96 + Math.random() * 0.08;
    const dest = this.sfxGain;
    switch (kind) {
      case "click":
        this.tone(now, 880 * vary, 0.06, "square", 0.05, dest, 660 * vary);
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
        this.tone(now, 196 * vary, 0.14, "square", 0.12, dest, 262 * vary);
        this.tone(now + 0.1, 392 * vary, 0.16, "square", 0.09, dest);
        break;
      case "unassign":
        this.tone(now, 330 * vary, 0.14, "square", 0.08, dest, 220 * vary);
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
      case "down":
        // Caída: golpe sordo grave + tono que se apaga.
        this.tone(now, 140, 0.5, "sine", 0.30, dest, 48);
        this.noiseBurst(now, 0.35, 0.18, "lowpass", 700, 140);
        this.tone(now + 0.12, 392, 0.5, "triangle", 0.10, dest, 196);
        break;
      case "revive":
        // Revivir: subida luminosa con brillo.
        [392, 523.25, 659.25, 783.99].forEach((f, i) =>
          this.tone(now + i * 0.09, f, 0.3, "triangle", 0.14, dest));
        this.tone(now + 0.36, 1046.5, 0.45, "sine", 0.12, dest);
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
