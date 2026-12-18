// Voz totalmente sintética: calcula el sonido desde cero con un sintetizador de formantes,
// sin grabaciones. Fuente (cuerdas vocales y ruido) -> resonancias de la boca -> audio.
const { ALPHABETS, normalizeSynth } = require('../renderer/synth-params');
const { PHONEMES, isVowel } = require('./phonemes');
const { numberToWords } = require('./numbers');
const LANGUAGES = { es: require('./spanish'), en: require('./english') };

const RATE = 22050;
const FRAME = 64; // muestras entre actualizaciones de los parámetros
const VOICES = [
  { id: 'synth:es', name: 'synth', lang: 'es' },
  { id: 'synth:en', name: 'synth', lang: 'en' },
];

// ---------- Del texto a los sonidos ----------

function textToPhones(text, lang) {
  const rules = LANGUAGES[lang];
  const phones = [], words = [];
  const token = /\p{L}[\p{L}\p{M}'’]*|\d+(?:[.,]\d+)*|[,;:()—–…]|[%&$€+=@]/gu;
  for (const match of text.matchAll(token)) {
    const raw = match[0];
    if (/^[,;:()—–…]/.test(raw)) {
      if (phones.length && phones.at(-1).p !== '_') phones.push({ p: '_' });
      continue;
    }
    let spoken;
    if (/^\d/.test(raw)) spoken = numberToWords(raw, lang);
    else if (rules.SYMBOLS[raw]) spoken = rules.SYMBOLS[raw];
    else spoken = rules.expand(raw.normalize('NFC').toLowerCase().replace(/['’]+$/, ''));
    const word = words.length;
    const found = spoken.split(' ').flatMap(w => rules.pronounce(w));
    if (!found.some(ph => ph.p)) continue;
    for (const ph of found) phones.push({ ...ph, word });
    words.push({ start: match.index, end: match.index + raw.length });
  }
  while (phones.at(-1)?.p === '_') phones.pop();
  return { phones: rules.connect(phones), words };
}

// Aplica el sonido que el usuario haya elegido para cada letra
function applyLetters(phones, letters) {
  const out = [];
  let previous = null;
  for (const ph of phones) {
    const edit = letters[ph.letter];
    const sound = edit?.sound;
    const same = previous && previous.letter === ph.letter && previous.word === ph.word && ph.letter === 'x';
    previous = ph;
    if (sound === 'none' || (sound && same)) continue;
    const p = sound || ph.p;
    if (p) out.push({ ...ph, p, edit });
  }
  return out;
}

// ---------- De los sonidos a los segmentos ----------

function nearbyVowel(phones, i) {
  for (const k of [i + 1, i - 1, i + 2, i - 2]) if (isVowel(phones[k]?.p)) return PHONEMES[phones[k].p].F;
  return PHONEMES.ax.F;
}

function toSegments(phones, rate, lang) {
  const segments = [];
  const lastNucleus = new Set();
  let last = null;
  phones.forEach((ph, i) => {
    if (ph.p === '_') { if (last !== null) lastNucleus.add(last); last = null; }
    else if (isVowel(ph.p)) last = i;
  });
  if (last !== null) lastNucleus.add(last);

  phones.forEach((ph, i) => {
    if (ph.p === '_') { segments.push({ phone: i, pause: true, ms: 220 / rate, F: PHONEMES.ax.F }); return; }
    const def = PHONEMES[ph.p];
    const edit = ph.edit;
    const near = nearbyVowel(phones, i);
    let F = def.F || near;
    let nf = def.nf;
    if (def.velar) {
      const f2 = Math.min(2400, Math.max(1000, near[1] * 1.12));
      F = [def.F[0], f2, Math.max(f2 + 350, near[2] * 0.95)];
      nf = nf || f2;
    }
    const scale = (edit?.duration ?? 1) / rate;
    const shape = f => (edit ? [f[0] * edit.f1, f[1] * edit.f2, f[2] * edit.f3] : f);
    const push = (ms, values) => segments.push({
      phone: i, ms: Math.max(4, ms), av: 0, ah: 0, af: 0, nf: nf || 4000, nw: def.nw || 2000, bw: def.bw || 1,
      vowel: def.type === 'vowel', gain: 10 ** ((edit?.volume ?? 0) / 20), noise: edit?.noise ?? 0, pitch: edit?.pitch ?? 0,
      ...values, F: shape(values.F || F),
    });

    if (def.type === 'vowel') {
      const stress = ph.stress ? 1.22 : lang === 'en' && ph.nucleus ? 0.85 : 1;
      const ms = def.ms * stress * (ph.nucleus === false ? 0.65 : 1) * (lastNucleus.has(i) ? 1.2 : 1) * scale;
      const av = ph.stress ? 1 : 0.85;
      push(def.to ? ms * 0.5 : ms, { av });
      if (def.to) push(ms * 0.5, { av: av * 0.9, F: def.to });
    } else if (def.type === 'stop') {
      push(def.ms * scale, { av: def.voiced ? 0.13 : 0, closed: true, bw: 2 });
      push(Math.min(14, (def.voiced ? 7 : 11) * scale), { af: def.af * (def.voiced ? 0.6 : 1), burst: true });
      const aspirated = lang === 'en' && !def.voiced && phones[i - 1]?.p !== 's' && isVowel(phones[i + 1]?.p);
      if (!def.voiced) push((aspirated ? 42 : def.velar ? 18 : 8) * scale, { ah: aspirated ? 0.5 : 0.25, F: F.map((f, k) => (f + near[k]) / 2) });
    } else if (def.type === 'affricate') {
      push(def.ms * 0.45 * scale, { av: def.av * 0.4, closed: true, bw: 2 });
      push(def.ms * 0.6 * scale, { af: def.af, av: def.av });
    } else if (def.type === 'breath') push(def.ms * scale, { ah: 0.45 });
    else if (def.type === 'tap') {
      for (let k = 0; k < def.count; k++) {
        if (k) push(def.ms * scale, { av: 0.65, F: [480, F[1], F[2]] });
        push(def.ms * scale, { av: 0.16, bw: 1.8 });
      }
    } else push(def.ms * scale, { av: def.av || 0, af: def.af || 0 });
  });

  let time = 20;
  for (const s of segments) { s.start = time; time += s.ms; s.end = time; }
  return { segments, total: time + 40 };
}

// ---------- Entonación (en semitonos) ----------

function intonationCurve(segments, phones, ending) {
  const points = [];
  const phrases = [];
  let phrase = null;
  for (const s of segments) {
    if (s.pause) { phrase = null; continue; }
    if (!phrase) phrases.push(phrase = { start: s.start, accents: [] });
    phrase.end = s.end;
    const ph = phones[s.phone];
    if (ph.stress && s.vowel && phrase.accents.at(-1)?.phone !== s.phone) phrase.accents.push({ phone: s.phone, at: s.start + s.ms * 0.6 });
  }
  phrases.forEach((p, i) => {
    const kind = i < phrases.length - 1 ? 'comma' : ending;
    const nucleus = p.accents.at(-1)?.at ?? (p.start + p.end) / 2;
    points.push({ ...p, nucleus, final: { comma: 2.5, question: 7, statement: -4 }[kind] });
  });
  return t => {
    const p = points.find(q => t <= q.end) || points.at(-1);
    if (!p) return 0;
    let value = 1.8 - 3.2 * Math.max(0, Math.min(1, (t - p.start) / (p.end - p.start)));
    for (const a of p.accents) value += (a.at === p.nucleus && p.final < 0 ? 1.5 : 2.8) * Math.exp(-(((t - a.at) / 75) ** 2));
    if (t > p.nucleus) value += p.final * Math.min(1, (t - p.nucleus) / Math.max(60, p.end - p.nucleus));
    return value;
  };
}

// ---------- Generación del audio ----------

const ease = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// Valor de cada parámetro en el instante t, con transiciones entre segmentos vecinos
function interpolate(segments, index, t, read, reach) {
  const now = segments[index], value = read(now);
  const blend = (a, b) => {
    const left = Math.min(reach(a, b), a.ms / 2), right = Math.min(reach(b, a), b.ms / 2);
    return ease((t - (b.start - left)) / (left + right || 1));
  };
  const before = segments[index - 1], after = segments[index + 1];
  if (before && t < now.start + now.ms / 2) {
    const x = blend(before, now);
    if (x < 1) return read(before) + (value - read(before)) * x;
  } else if (after) {
    const x = blend(now, after);
    if (x > 0) return value + (read(after) - value) * x;
  }
  return value;
}

function resonator() {
  let a = 0, b = 0, c = 0, y1 = 0, y2 = 0;
  return {
    set(f, bw) {
      const r = Math.exp(-Math.PI * bw / RATE);
      c = -r * r;
      b = 2 * r * Math.cos(2 * Math.PI * Math.min(f, RATE * 0.47) / RATE);
      a = 1 - b - c;
    },
    run(x) { const y = a * x + b * y1 + c * y2; y2 = y1; y1 = y; return y; },
  };
}

// Filtro de banda para el ruido, con nivel de salida constante
function noiseBand() {
  let b0 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return {
    set(f, bw) {
      const w = 2 * Math.PI * Math.min(f, RATE * 0.45) / RATE;
      const alpha = Math.sin(w) * Math.min(bw / f, 3) / 2;
      const level = 1 / (0.577 * Math.sqrt(Math.min(1, Math.PI / 2 * bw / (RATE / 2))));
      b0 = alpha / (1 + alpha) * level; a1 = -2 * Math.cos(w) / (1 + alpha); a2 = (1 - alpha) / (1 + alpha);
    },
    run(x) { const y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; },
  };
}

// Suaviza los saltos de las ondas de sierra y cuadrada
function blep(p, step) {
  if (p < step) { const x = p / step; return x + x - x * x - 1; }
  if (p > 1 - step) { const x = (p - 1) / step; return x * x + x + x + 1; }
  return 0;
}

function render(segments, total, curve, voice, pitch) {
  const length = Math.ceil(total / 1000 * RATE);
  const out = new Float32Array(length);
  if (!segments.length) return out;
  // Silencio en los extremos, para que el sonido arranque y termine con suavidad
  const edge = (start, end, F) => ({ start, end, ms: end - start, F, pause: true });
  const track = [edge(0, 20, segments[0].F), ...segments, edge(total - 40, total, segments.at(-1).F)];

  const whisper = voice.wave === 'whisper';
  const coarticulation = 25 + (1 - voice.articulation) * 110;
  const formantReach = (own, other) => (own.vowel ? (other.vowel ? coarticulation * 0.8 : coarticulation) : own.burst ? 1 : 9);
  const amplitudeReach = (own, other) => (own.burst || other.burst ? 1.5 : 6);
  const formants = [0, 1, 2, 3, 4].map(resonator);
  const friction = noiseBand();
  const tiltCutoff = 500 * 18 ** voice.brightness;
  const tilt = 1 - Math.exp(-2 * Math.PI * tiltCutoff / RATE);
  const base = voice.f0 * 2 ** (pitch / 12);

  let seed = 12345;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  let phase = 0, jitter = 1, shimmer = 1, low = 0, index = 0;
  const now = { f0: base, av: 0, ah: 0, af: 0 };

  for (let start = 0; start < length; start += FRAME) {
    const t = start / RATE * 1000;
    while (index < track.length - 1 && t >= track[index].end) index++;
    const amplitude = read => interpolate(track, index, t, read, amplitudeReach);
    const formant = k => interpolate(track, index, t, s => s.F[k], formantReach);

    let av = amplitude(s => (s.av || 0) * (s.gain ?? 1) * (1 - (s.noise || 0) * 0.7));
    let ah = amplitude(s => ((s.ah || 0) + (s.av || 0) * ((s.noise || 0) * 0.7 + voice.breath * 0.35)) * (s.gain ?? 1));
    const af = amplitude(s => (s.af || 0) * (s.gain ?? 1) * (1 + (s.noise || 0)));
    if (whisper) { ah += av * 0.6; av = 0; }
    const bw = amplitude(s => s.bw || 1) / voice.resonance;
    const semitones = curve(t) * voice.intonation + interpolate(track, index, t, s => s.pitch || 0, () => 25)
      + voice.vibrato * Math.sin(2 * Math.PI * voice.vibratoRate * t / 1000);
    const f0 = Math.min(900, Math.max(30, base * 2 ** (semitones / 12)));

    // F1 nunca baja del tono: en voces agudas se perdería la vocal
    formants[0].set(Math.max(formant(0) * voice.tract, f0 * 1.02), 70 * bw);
    formants[1].set(formant(1) * voice.tract, 95 * bw);
    formants[2].set(formant(2) * voice.tract, 140 * bw);
    formants[3].set(3500 * voice.tract, 250 * bw);
    formants[4].set(4500 * voice.tract, 300 * bw);
    const s = track[index];
    friction.set((s.nf || 4000) * Math.sqrt(voice.tract), s.nw || 2000);

    const end = Math.min(length, start + FRAME);
    const from = { ...now };
    for (let i = start; i < end; i++) {
      const x = (i - start) / FRAME;
      const step = (from.f0 + (f0 - from.f0) * x) * jitter / RATE;
      phase += step;
      if (phase >= 1) {
        phase -= 1;
        jitter = 1 + random() * (0.004 + voice.rough * 0.09);
        shimmer = 1 + random() * (0.02 + voice.rough * 0.45);
      }
      let pulse;
      if (voice.wave === 'saw') pulse = -(2 * phase - 1 - blep(phase, step)) * 0.45;
      else if (voice.wave === 'square') pulse = ((phase < 0.5 ? 1 : -1) + blep(phase, step) - blep((phase + 0.5) % 1, step)) * 0.32;
      else { const g = phase / 0.6; pulse = g < 1 ? 2 * g - 3 * g * g : 0; }
      low += tilt * (pulse * shimmer - low);

      const noise = random();
      const voiced = low * (from.av + (av - from.av) * x);
      const air = noise * (from.ah + (ah - from.ah) * x) * (av > 0.1 && phase > 0.5 ? 0.5 : 1) * 0.14;
      let y = voiced + air;
      for (const r of formants) y = r.run(y);
      y += friction.run(noise) * (from.af + (af - from.af) * x) * voice.consonants * 2.2;
      out[i] = Math.tanh(y * 0.6);
    }
    Object.assign(now, { f0, av, ah, af });
  }
  return out;
}

// ---------- Uso ----------

function toWav(samples) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + samples.length * 2, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(RATE, 24); buffer.writeUInt32LE(RATE * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((x, i) => buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), 44 + i * 2));
  return buffer;
}

// Con `letter` genera solo el sonido de esa letra; las consonantes, seguidas de una «a»
function letterPhones(letter, lang) {
  const entry = ALPHABETS[lang].find(([l]) => l === letter);
  const ph = { p: entry[2], letter, nucleus: true, stress: true, word: 0 };
  return { entry, phones: [ph] };
}

async function synthesize({ text = '', letter, voice, rate = 1, pitch = 1, synth }) {
  const lang = voice === 'synth:en' ? 'en' : 'es';
  await LANGUAGES[lang].load?.();
  const settings = normalizeSynth(synth);
  const spoken = letter ? { ...letterPhones(letter, lang), words: [] } : textToPhones(text, lang);
  const phones = applyLetters(spoken.phones, settings.letters[lang]);
  if (letter && !isVowel(phones[0]?.p)) phones.push({ p: lang === 'en' ? 'aa' : 'a', nucleus: true, stress: true, word: 0 });

  const { segments, total } = toSegments(phones, Math.max(0.3, Math.min(6, rate)), lang);
  const question = /\?["»”)\s]*$/.test(text) && !LANGUAGES[lang].isWhQuestion(text);
  const curve = intonationCurve(segments, phones, question ? 'question' : 'statement');
  const samples = render(segments, total, curve, settings, (pitch - 1) * 12);

  const times = new Map();
  for (const s of segments) {
    const { word } = phones[s.phone];
    if (word !== undefined && !times.has(word)) times.set(word, s.start / 1000);
  }
  const words = spoken.words.flatMap((w, i) => (times.has(i) ? [{ time: times.get(i), ...w }] : []));
  return { audio: toWav(samples), words, phones, segments };
}

module.exports = { VOICES, synthesize, textToPhones };
