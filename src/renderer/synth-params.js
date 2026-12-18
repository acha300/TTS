// Valores editables de la voz sintética. Los comparten el panel y el sintetizador.

const WAVES = ['natural', 'saw', 'square', 'whisper'];

const VOICE_PARAMS = [
  { id: 'f0', min: 50, max: 400, step: 5, value: 120, unit: 'Hz' },
  { id: 'intonation', min: 0, max: 2, step: 0.1, value: 1, unit: '%' },
  { id: 'tract', min: 0.7, max: 1.4, step: 0.02, value: 1, unit: '±%' },
  { id: 'brightness', min: 0, max: 1, step: 0.05, value: 0.6, unit: '%' },
  { id: 'resonance', min: 0.4, max: 2.5, step: 0.1, value: 1, unit: '%' },
  { id: 'articulation', min: 0, max: 1, step: 0.05, value: 0.7, unit: '%' },
  { id: 'consonants', min: 0, max: 2, step: 0.1, value: 1, unit: '%' },
  { id: 'breath', min: 0, max: 1, step: 0.05, value: 0.1, unit: '%' },
  { id: 'rough', min: 0, max: 1, step: 0.05, value: 0.1, unit: '%' },
  { id: 'vibrato', min: 0, max: 2, step: 0.1, value: 0, unit: 'st' },
  { id: 'vibratoRate', min: 2, max: 10, step: 0.5, value: 5, unit: 'Hz' },
];

const LETTER_PARAMS = [
  { id: 'duration', min: 0.4, max: 2.5, step: 0.05, value: 1, unit: '%' },
  { id: 'pitch', min: -12, max: 12, step: 1, value: 0, unit: 'st' },
  { id: 'volume', min: -12, max: 12, step: 1, value: 0, unit: 'dB' },
  { id: 'noise', min: 0, max: 1, step: 0.05, value: 0, unit: '%' },
  { id: 'f1', min: 0.6, max: 1.5, step: 0.02, value: 1, unit: '±%' },
  { id: 'f2', min: 0.6, max: 1.5, step: 0.02, value: 1, unit: '±%' },
  { id: 'f3', min: 0.6, max: 1.5, step: 0.02, value: 1, unit: '±%' },
];

const BASE_VOICES = {
  man: {},
  woman: { f0: 205, tract: 1.16, breath: 0.2 },
  child: { f0: 290, tract: 1.34, breath: 0.15 },
  giant: { f0: 65, tract: 0.8, rough: 0.25 },
  android: { f0: 100, intonation: 0, wave: 'saw', rough: 0, articulation: 1, resonance: 1.6, breath: 0 },
  ghost: { wave: 'whisper' },
};

// letra, palabra de ejemplo, sonido habitual
const ALPHABETS = {
  es: [
    ['a', 'casa', 'a'], ['b', 'bota', 'b'], ['c', 'copa', 'k'], ['ch', 'chico', 'ch'], ['d', 'dedo', 'd'],
    ['e', 'mesa', 'e'], ['f', 'foca', 'f'], ['g', 'gato', 'g'], ['h', 'hola', ''], ['i', 'pino', 'i'],
    ['j', 'jota', 'x'], ['k', 'kilo', 'k'], ['l', 'luna', 'l'], ['ll', 'lluvia', 'yy'], ['m', 'mano', 'm'],
    ['n', 'nube', 'n'], ['ñ', 'niño', 'ny'], ['o', 'oso', 'o'], ['p', 'pato', 'p'], ['q', 'queso', 'k'],
    ['r', 'pera', 'r'], ['rr', 'perro', 'rr'], ['s', 'sopa', 's'], ['t', 'taza', 't'], ['u', 'uva', 'u'],
    ['v', 'vaca', 'b'], ['w', 'web', 'w'], ['x', 'taxi', 'k'], ['y', 'yema', 'yy'], ['z', 'zapato', 's'],
  ],
  en: [
    ['a', 'cat', 'ae'], ['b', 'boat', 'b'], ['c', 'cup', 'k'], ['ch', 'cheese', 'ch'], ['d', 'dog', 'd'],
    ['e', 'bed', 'eh'], ['f', 'fish', 'f'], ['g', 'goat', 'g'], ['h', 'house', 'h'], ['i', 'ship', 'ih'],
    ['j', 'jump', 'jh'], ['k', 'kite', 'k'], ['l', 'lemon', 'll'], ['m', 'moon', 'm'], ['n', 'nose', 'n'],
    ['ng', 'song', 'ng'], ['o', 'hot', 'aa'], ['p', 'pen', 'p'], ['q', 'queen', 'k'], ['r', 'red', 'rh'],
    ['s', 'sun', 's'], ['sh', 'shoe', 'sh'], ['t', 'table', 't'], ['th', 'think', 'th'], ['u', 'sun', 'ah'],
    ['v', 'voice', 'v'], ['w', 'water', 'w'], ['x', 'box', 'k'], ['y', 'yes', 'j'], ['z', 'zoo', 'z'],
  ],
};

// Sonidos que se pueden asignar a una letra: [id, palabra de ejemplo]
const SOUNDS = {
  vowels: [
    ['a', 'casa'], ['e', 'mesa'], ['i', 'pino'], ['o', 'oso'], ['u', 'uva'],
    ['iy', 'see'], ['ih', 'ship'], ['eh', 'bed'], ['ae', 'cat'], ['aa', 'hot'], ['ao', 'law'], ['uh', 'book'],
    ['uw', 'moon'], ['ah', 'sun'], ['ax', 'about'], ['er', 'bird'],
    ['ey', 'day'], ['ay', 'my'], ['oy', 'boy'], ['aw', 'now'], ['ow', 'go'],
  ],
  consonants: [
    ['b', 'bota'], ['ch', 'chico'], ['d', 'dedo'], ['f', 'foca'], ['g', 'gato'], ['h', 'house'], ['j', 'yes'],
    ['jh', 'jump'], ['k', 'copa'], ['l', 'luna'], ['ll', 'lemon'], ['m', 'mano'], ['n', 'nube'], ['ng', 'song'],
    ['ny', 'niño'], ['p', 'pato'], ['r', 'pera'], ['rh', 'red'], ['rr', 'perro'], ['s', 'sopa'], ['sh', 'shoe'],
    ['t', 'taza'], ['th', 'think'], ['dh', 'this'], ['v', 'voice'], ['w', 'water'], ['x', 'jota'],
    ['yy', 'lluvia'], ['z', 'zoo'], ['zh', 'vision'],
  ],
};
const SOUND_IDS = [...SOUNDS.vowels, ...SOUNDS.consonants].map(([id]) => id);

function pick(params, source) {
  const out = {};
  for (const { id, min, max, value } of params) {
    const v = Number(source?.[id] ?? value);
    out[id] = Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : value;
  }
  return out;
}

// sound: '' = automático, 'none' = muda, o un sonido de SOUNDS
function normalizeLetter(source) {
  const sound = source?.sound;
  return { ...pick(LETTER_PARAMS, source), sound: sound === 'none' || SOUND_IDS.includes(sound) ? sound : '' };
}

function isDefaultLetter(letter) {
  return !letter.sound && LETTER_PARAMS.every(p => letter[p.id] === p.value);
}

// Completa lo que falte y descarta valores no válidos. Solo se guardan las letras modificadas.
function normalizeSynth(source) {
  const letters = {};
  for (const lang in ALPHABETS) {
    letters[lang] = {};
    for (const [letter] of ALPHABETS[lang]) {
      const saved = source?.letters?.[lang]?.[letter];
      if (!saved) continue;
      const value = normalizeLetter(saved);
      if (!isDefaultLetter(value)) letters[lang][letter] = value;
    }
  }
  return { ...pick(VOICE_PARAMS, source), wave: WAVES.includes(source?.wave) ? source.wave : 'natural', letters };
}

if (typeof module !== 'undefined') {
  module.exports = { ALPHABETS, BASE_VOICES, LETTER_PARAMS, SOUNDS, SOUND_IDS, VOICE_PARAMS, WAVES, normalizeLetter, normalizeSynth };
}
