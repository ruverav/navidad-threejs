/**
 * Caja de música procedural: interpreta "Noche de Paz" (Stille Nacht,
 * Franz Xaver Gruber, 1818; dominio público) en su versión tradicional
 * de 12 compases en 6/8, con timbre de caja de música, un colchón armónico
 * muy suave y reverberación generada. No usa archivos de audio.
 *
 * El ritmo se programa con tiempos absolutos de Web Audio (no con temporizadores
 * para cada nota), de modo que el pulso no se desplaza aunque la pestaña sufra
 * pequeñas pausas. El temporizador solo se encarga de programar con antelación.
 */

// 6/8: dos pulsos por compás (negra con puntillo). 40 ppm: balanceo muy pausado de nana.
const BPM_DOTTED = 40;
const EIGHTH = 60 / BPM_DOTTED / 3; // duración de una corchea en segundos
const BAR = EIGHTH * 6; // compás completo: 6 corcheas

/**
 * Melodía en C mayor. Cada compás es una lista de [nota MIDI, duración en corcheas]
 * y suma exactamente 6 corcheas:
 *
 *   1  G> A G E3      2  G> A G E3      3  D2 D B3       4  C2 C G3
 *   5  A2 A C>B A     6  G> A G E3      7  A2 A C>B A    8  G> A G E3
 *   9  D2 D F>D B    10  C3 E3         11  C G E G>F D   12  C6
 *
 * `>` indica el ritmo punteado característico (corchea con puntillo + semicorchea).
 */
const MELODY = [
  [[67, 1.5], [69, 0.5], [67, 1], [64, 3]],
  [[67, 1.5], [69, 0.5], [67, 1], [64, 3]],
  [[74, 2], [74, 1], [71, 3]],
  [[72, 2], [72, 1], [67, 3]],
  [[69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1]],
  [[67, 1.5], [69, 0.5], [67, 1], [64, 3]],
  [[69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1]],
  [[67, 1.5], [69, 0.5], [67, 1], [64, 3]],
  [[74, 2], [74, 1], [77, 1.5], [74, 0.5], [71, 1]],
  [[72, 3], [76, 3]],
  [[72, 1], [67, 1], [64, 1], [67, 1.5], [65, 0.5], [62, 1]],
  [[60, 6]],
];

const CHORDS = {
  C: { pad: [48, 55, 64], bass: 36 }, // Do3 Sol3 Mi4 / Do2
  F: { pad: [53, 57, 60], bass: 41 }, // Fa3 La3 Do4 / Fa2
  G: { pad: [55, 59, 62], bass: 43 }, // Sol3 Si3 Re4 / Sol2
};

/**
 * Armonía por compás. Cada compás puede tener uno o dos acordes;
 * el compás 11 cambia de Do a Sol justo en la tercera corchea, como en la partitura.
 */
const HARMONY = [
  [['C', 6]],
  [['C', 6]],
  [['G', 6]],
  [['C', 6]],
  [['F', 6]],
  [['C', 6]],
  [['F', 6]],
  [['C', 6]],
  [['G', 6]],
  [['C', 6]],
  [['C', 3], ['G', 3]],
  [['C', 6]],
];

const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export class MusicBox {
  constructor() {
    this.ctx = null;
    this.playing = false;
    this.ready = false;
    this._timer = null;
    this._bar = 0;
    this._loopStartTime = 0;
    this._nextBarTime = 0;
    this._session = 0;
    this._volume = 0.9;
  }

  get supported() {
    return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
  }

  _build() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Cadena: voces -> bus seco + envío a reverberación -> compresor -> salida
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.dry = ctx.createGain();
    this.dry.gain.value = 0.84;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.3;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.3;

    const convolver = ctx.createConvolver();
    convolver.buffer = this._makeImpulse(ctx, 2.8, 2.7);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 6400;
    lowpass.Q.value = 0.4;

    this.master.connect(lowpass);
    lowpass.connect(compressor);
    compressor.connect(ctx.destination);

    // Las voces entran a `dry` y a `reverbSend`; ambas van a `master`
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.42;
    this.reverbSend.connect(convolver);
    convolver.connect(this.wet);
    this.wet.connect(this.master);
    this.dry.connect(this.master);

    this.ready = true;
  }

  _makeImpulse(ctx, seconds, decay) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let smooth = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const white = Math.random() * 2 - 1;
        // Filtro paso bajo sencillo para que la cola sea cálida y difusa
        smooth = smooth * 0.72 + white * 0.28;
        // Un leve silencio inicial evita que la reverberación emborrone el ataque
        const onset = Math.min(1, Math.max(0, (t - 0.012) / 0.02));
        data[i] = smooth * Math.pow(1 - t, decay) * onset;
      }
    }
    return impulse;
  }

  _voiceBus(pan = 0) {
    const ctx = this.ctx;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = pan;

    const output = ctx.createGain();
    output.gain.value = 1;

    if (panner) {
      output.connect(panner);
      panner.connect(this.dry);
      panner.connect(this.reverbSend);
    } else {
      output.connect(this.dry);
      output.connect(this.reverbSend);
    }
    return output;
  }

  /** Timbre de lámina de caja de música: ataque limpio y cola metálica dulce. */
  _playBell(midi, when, durationBeats = 3, velocity = 1) {
    const ctx = this.ctx;
    const freq = midiToFreq(midi);
    const pan = Math.max(-0.42, Math.min(0.42, (midi - 67) / 36));
    const bus = this._voiceBus(pan);

    // Las notas cortas no deben alargarse hasta pisar la siguiente sílaba
    const ring = Math.min(3.0, Math.max(0.95, durationBeats * EIGHTH + 0.82));

    const partials = [
      { ratio: 1.0, gain: 0.19, decay: ring },
      { ratio: 2.0, gain: 0.048, decay: ring * 0.5 },
      { ratio: 3.0, gain: 0.018, decay: ring * 0.28 },
      { ratio: 4.0, gain: 0.008, decay: ring * 0.18 },
    ];

    for (const partial of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * partial.ratio;

      const env = ctx.createGain();
      const peak = partial.gain * velocity;
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, when + partial.decay);

      osc.connect(env);
      env.connect(bus);
      osc.start(when);
      osc.stop(when + partial.decay + 0.05);
    }

    // "Tic" metálico muy breve que marca la articulación de cada nota
    const tine = ctx.createOscillator();
    tine.type = 'triangle';
    tine.frequency.value = freq * 2.0;
    const tineEnv = ctx.createGain();
    tineEnv.gain.setValueAtTime(0.0001, when);
    tineEnv.gain.linearRampToValueAtTime(0.019 * velocity, when + 0.003);
    tineEnv.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);
    tine.connect(tineEnv);
    tineEnv.connect(bus);
    tine.start(when);
    tine.stop(when + 0.28);
  }

  /** Colchón armónico suave para un acorde que dura `eighths` corcheas. */
  _playPad(chordName, when, eighths = 6) {
    const ctx = this.ctx;
    const chord = CHORDS[chordName];
    const span = eighths * EIGHTH;
    const attack = Math.min(0.5, span * 0.28);
    const release = Math.min(1.05, 0.45 + span * 0.25);
    const duration = span + release;

    const bus = this._voiceBus(0);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 540;
    filter.Q.value = 0.3;
    filter.connect(bus);

    chord.pad.forEach((midi, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = midiToFreq(midi);
      osc.detune.value = (i - 1) * 3;

      const env = ctx.createGain();
      const peak = i === 0 ? 0.05 : 0.027;
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + attack);
      env.gain.setValueAtTime(peak, when + span * 0.78);
      env.gain.linearRampToValueAtTime(0.0001, when + duration);

      osc.connect(env);
      env.connect(filter);
      osc.start(when);
      osc.stop(when + duration + 0.05);
    });

    // Bajo muy suave, solo para dar calor y apoyar el pulso del compás
    const bass = ctx.createOscillator();
    bass.type = 'sine';
    bass.frequency.value = midiToFreq(chord.bass);
    const bassEnv = ctx.createGain();
    const bassDecay = Math.min(2.8, span + 0.9);
    bassEnv.gain.setValueAtTime(0.0001, when);
    bassEnv.gain.linearRampToValueAtTime(0.06, when + 0.09);
    bassEnv.gain.exponentialRampToValueAtTime(0.0001, when + bassDecay);
    bass.connect(bassEnv);
    bassEnv.connect(bus);
    bass.start(when);
    bass.stop(when + bassDecay + 0.05);
  }

  _scheduleBar(barIndex, barStart) {
    const bar = MELODY[barIndex % MELODY.length];
    const harmony = HARMONY[barIndex % HARMONY.length];

    // Acordes: al inicio y, si el compás lo pide, en la corchea correspondiente
    let chordOffset = 0;
    for (const [chordName, eighths] of harmony) {
      this._playPad(chordName, barStart + chordOffset * EIGHTH, eighths);
      chordOffset += eighths;
    }

    // Melodía: las notas del pulso suenan un poco más llenas que los semitonos de adorno
    let offset = 0;
    for (const [midi, eighths] of bar) {
      const when = barStart + offset * EIGHTH;
      const onBeat = Math.abs(offset % 3) < 0.001;
      const velocity = (onBeat ? 1.0 : 0.9) + ((barIndex + Math.round(offset * 2)) % 3) * 0.015;
      this._playBell(midi, when, eighths, velocity);
      offset += eighths;
    }
  }

  _pump() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;

    // Programamos con ~1 s de antelación; los tiempos salen siempre del ancla del bucle,
    // nunca del momento en que despierta el temporizador.
    const horizon = ctx.currentTime + 1.0;
    let guard = 0;
    while (this._nextBarTime < horizon && guard < 8) {
      guard++;
      if (this._nextBarTime < ctx.currentTime - 0.05) {
        // Si el navegador ha retenido el temporizador, retomamos el pulso sin retraso acumulado
        this._loopStartTime = ctx.currentTime + 0.08 - this._bar * BAR;
        this._nextBarTime = this._loopStartTime + this._bar * BAR;
      }
      this._scheduleBar(this._bar, this._nextBarTime);
      this._bar += 1;
      this._nextBarTime = this._loopStartTime + this._bar * BAR;
    }
  }

  async start() {
    if (!this.supported) return false;
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }

    // Cada reproducción estrena contexto: así no quedan notas programadas
    // de la sesión anterior sonando al volver a encender la música.
    if (this.ctx) {
      const previous = this.ctx;
      this.ctx = null;
      this.ready = false;
      previous.close().catch(() => {});
    }
    this._build();

    const ctx = this.ctx;
    const session = ++this._session;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (error) {
        console.warn('No se pudo reanudar el audio:', error);
      }
    }
    if (session !== this._session) {
      ctx.close().catch(() => {});
      return false;
    }

    this.playing = true;
    this._bar = 0;
    this._loopStartTime = ctx.currentTime + 0.3;
    this._nextBarTime = this._loopStartTime;

    const now = ctx.currentTime;
    this.master.gain.setValueAtTime(0.0001, now);
    this.master.gain.linearRampToValueAtTime(this._volume, now + 0.5);

    this._pump();
    this._timer = setInterval(() => this._pump(), 100);
    return true;
  }

  stop() {
    this._session++;
    this.playing = false;
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.linearRampToValueAtTime(0.0001, now + 0.4);
    // Cerrar el contexto cuando ya se ha desvanecido el sonido
    setTimeout(() => {
      if (!this.playing && this.ctx === ctx) {
        this.ctx = null;
        this.ready = false;
        ctx.close().catch(() => {});
      }
    }, 600);
  }

  async toggle() {
    if (this.playing) {
      this.stop();
      return false;
    }
    return this.start();
  }

  dispose() {
    this.stop();
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.ready = false;
      ctx.close().catch(() => {});
    }
  }
}
