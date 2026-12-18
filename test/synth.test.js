const { test } = require('node:test');
const assert = require('node:assert/strict');
const { synthesize, textToPhones } = require('../src/synth');
const { numberToWords } = require('../src/synth/numbers');
const { ALPHABETS, BASE_VOICES, SOUND_IDS, normalizeSynth } = require('../src/renderer/synth-params');

const sounds = (text, lang) => textToPhones(text, lang).phones.map(ph => ph.p).filter(Boolean).join(' ');
const level = audio => {
  let sum = 0;
  for (let i = 44; i < audio.length; i += 2) sum += audio.readInt16LE(i) ** 2;
  return Math.sqrt(sum / ((audio.length - 44) / 2));
};

test('lee números en los dos idiomas', () => {
  const es = { 0: 'cero', 21: 'veintiuno', 100: 'cien', 101: 'ciento uno', '21.000': 'veintiún mil', 1999: 'mil novecientos noventa y nueve',
    1000000: 'un millón', '3.5': 'tres punto cinco', '2,75': 'dos coma siete cinco', '007': 'cero cero siete' };
  for (const n in es) assert.equal(numberToWords(n, 'es'), es[n]);
  const en = { 21: 'twenty one', '1,000': 'one thousand', 342: 'three hundred forty two', '3.14': 'three point one four' };
  for (const n in en) assert.equal(numberToWords(n, 'en'), en[n]);
});

test('aplica las reglas de pronunciación del español', () => {
  const words = { queso: 'k e s o', guitarra: 'g i t a rr a', pingüino: 'p i ng g w i n o', jirafa: 'x i r a f a', hola: 'o l a',
    ciudad: 's j u dd a dd', muy: 'm w i', taxi: 't a k s i', escena: 'e s e n a', méxico: 'm e x i k o', enrique: 'e n rr i k e', lluvia: 'yy u bb j a' };
  for (const w in words) assert.equal(sounds(w, 'es'), words[w], w);
  const stressed = w => textToPhones(w, 'es').phones.findIndex(ph => ph.stress);
  assert.deepEqual(['casa', 'reloj', 'cantó', 'cantan'].map(stressed), [1, 3, 4, 1]);
});

test('usa el diccionario inglés y sabe qué letra produce cada sonido', async () => {
  await synthesize({ text: 'a', voice: 'synth:en' });
  assert.equal(sounds('think', 'en'), 'th ih ng k');
  assert.deepEqual(textToPhones('school', 'en').phones.map(ph => ph.letter), ['s', 'ch', 'o', 'l']);
  assert.equal(textToPhones('ship', 'en').phones[0].letter, 'sh');
  assert.ok(sounds('zorbflake', 'en').length > 0);
});

test('todos los sonidos, letras y voces base generan audio', async () => {
  for (const lang of ['es', 'en']) {
    const voice = 'synth:' + lang;
    for (const [letter, word] of ALPHABETS[lang]) {
      assert.ok(level((await synthesize({ letter, voice })).audio) > 300, `${lang} ${letter}`);
      const used = textToPhones(word, lang).phones.map(ph => ph.letter);
      assert.ok(used.includes(letter), `«${word}» no contiene la letra ${letter}`);
    }
  }
  for (const sound of SOUND_IDS) {
    const synth = { letters: { es: { a: { sound } } } };
    assert.ok(level((await synthesize({ letter: 'a', voice: 'synth:es', synth })).audio) > 100, sound);
  }
  for (const name in BASE_VOICES) {
    const { audio } = await synthesize({ text: 'Hola, ¿qué tal?', voice: 'synth:es', synth: BASE_VOICES[name] });
    assert.ok(level(audio) > 300, name);
  }
});

test('cambiar una letra solo afecta a las palabras que la llevan', async () => {
  const say = (text, letters) => synthesize({ text, voice: 'synth:es', synth: { letters: { es: letters } } });
  for (const edit of [{ duration: 2 }, { pitch: 6 }, { volume: -10 }, { noise: 1 }, { f1: 0.7 }, { f2: 1.4 }, { f3: 0.7 }, { sound: 'th' }, { sound: 'none' }]) {
    assert.ok(!(await say('zapato', { z: edit })).audio.equals((await say('zapato', {})).audio), JSON.stringify(edit));
    assert.ok((await say('mano', { z: edit })).audio.equals((await say('mano', {})).audio));
  }
  assert.deepEqual((await say('taxi', { x: { sound: 'sh' } })).phones.map(ph => ph.p), ['t', 'a', 'sh', 'i']);
});

test('sitúa cada palabra en el texto y admite textos sin sonido', async () => {
  const text = 'Son 25 casas, ¿verdad?';
  const { words } = await synthesize({ text, voice: 'synth:es' });
  assert.deepEqual(words.map(w => text.slice(w.start, w.end)), ['Son', '25', 'casas', 'verdad']);
  assert.ok(words.every((w, i) => !i || w.time > words[i - 1].time));
  for (const voice of ['synth:es', 'synth:en']) assert.equal((await synthesize({ text: '中文 …', voice })).words.length, 0);
});

test('descarta valores guardados no válidos', () => {
  const synth = normalizeSynth({ f0: 9999, tract: 'x', wave: 'nada', letters: { es: { a: { f1: 1 }, b: { sound: 'p' }, zz: { f1: 2 } } } });
  assert.equal(synth.f0, 400);
  assert.equal(synth.tract, 1);
  assert.equal(synth.wave, 'natural');
  assert.deepEqual(Object.keys(synth.letters.es), ['b']);
});
