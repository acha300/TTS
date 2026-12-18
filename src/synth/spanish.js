// Pronunciación del español (seseo latinoamericano) a partir de sus reglas de escritura.
const EXCEPTIONS = {
  méxico: 'méjico', mexicano: 'mejicano', mexicana: 'mejicana', mexicanos: 'mejicanos', mexicanas: 'mejicanas',
  oaxaca: 'oajaca', texas: 'tejas',
};
const UNSTRESSED = new Set(('el la los las un una de del al a en y e o u que se me te le lo les nos su sus mi mis tu tus '
  + 'por para con sin si como pero ni').split(' '));
const LETTER_NAMES = {
  b: 'be', c: 'ce', d: 'de', f: 'efe', g: 'ge', h: 'hache', j: 'jota', k: 'ka', l: 'ele', m: 'eme', n: 'ene', ñ: 'eñe', p: 'pe',
  q: 'ku', r: 'erre', s: 'ese', t: 'te', v: 'uve', w: 'doble u', x: 'equis', y: 'ye', z: 'zeta',
};
const SYMBOLS = { '%': 'por ciento', '&': 'y', $: 'pesos', '€': 'euros', '+': 'más', '=': 'igual a', '@': 'arroba' };
const PLAIN = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' };
const SIMPLE = { b: 'b', d: 'd', f: 'f', j: 'x', k: 'k', l: 'l', m: 'm', n: 'n', ñ: 'ny', p: 'p', s: 's', t: 't', v: 'b', w: 'w', z: 's' };

const isVowelLetter = c => !!c && 'aeiouáéíóúü'.includes(c);
const isFront = c => !!c && 'eiéí'.includes(c);

// Devuelve [{ p: sonido, letter: letra del alfabeto, vowel, nucleus, stress }]
function pronounce(original) {
  const word = (EXCEPTIONS[original] || original).replace(/[àâäã]/g, 'a').replace(/[èêë]/g, 'e').replace(/[ìîï]/g, 'i')
    .replace(/[òôöõ]/g, 'o').replace(/[ùû]/g, 'u').replace(/ç/g, 's');
  const out = [];
  const add = (p, letter) => out.push({ p, letter });
  for (let i = 0; i < word.length; i++) {
    const c = word[i], next = word[i + 1], pair = c + (next || '');
    if (pair === 'ch') { add('ch', 'ch'); i++; }
    else if (pair === 'll') { add('yy', 'll'); i++; }
    else if (pair === 'rr') { add('rr', 'rr'); i++; }
    else if (c === 'c') add(isFront(next) ? 's' : 'k', 'c');
    else if (c === 'q') { add('k', 'q'); if (next === 'u' && isFront(word[i + 2])) i++; }
    else if (c === 'g') {
      add(isFront(next) ? 'x' : 'g', 'g');
      if (next === 'u' && isFront(word[i + 2])) i++;
    }
    else if (c === 'h') add('', 'h');
    else if (c === 'r') add(i === 0 || 'nls'.includes(word[i - 1]) ? 'rr' : 'r', 'r');
    else if (c === 'x') { if (i > 0) add('k', 'x'); add('s', 'x'); }
    else if (c === 'y' && isVowelLetter(next)) add('yy', 'y');
    else if (c === 'y') out.push({ p: 'i', letter: 'y', vowel: true, weak: true });
    else if (isVowelLetter(c)) {
      const plain = PLAIN[c] || c;
      out.push({ p: plain, letter: plain, vowel: true, accent: 'áéíóú'.includes(c), weak: 'iuü'.includes(c) });
    }
    else if (SIMPLE[c]) add(SIMPLE[c], c);
  }
  // «escena», «innato»: dos consonantes iguales suenan como una
  const phones = out.filter((ph, i) => !(i && !ph.vowel && ph.p && ph.p === out[i - 1].p && ph.letter !== 'x'));

  // Diptongos: i, u sin tilde junto a otra vocal no forman sílaba
  phones.forEach((ph, i) => {
    if (!ph.vowel) return;
    if (ph.weak && phones[i + 1]?.vowel) { ph.p = ph.p === 'i' ? 'j' : 'w'; ph.vowel = false; }
    else ph.nucleus = !(ph.weak && i > 0 && phones[i - 1].nucleus);
  });

  const nuclei = phones.filter(ph => ph.nucleus);
  if (nuclei.length && !UNSTRESSED.has(original)) {
    const open = isVowelLetter(word.at(-1)) || 'ns'.includes(word.at(-1));
    const stressed = nuclei.find(ph => ph.accent) || nuclei[nuclei.length - (open && nuclei.length > 1 ? 2 : 1)];
    stressed.stress = true;
  }
  return phones;
}

// Cambios que dependen del sonido vecino, también entre palabras
function connect(phones) {
  const sounding = phones.filter(ph => ph.p);
  sounding.forEach((ph, i) => {
    const next = sounding[i + 1]?.p;
    if (ph.p !== 'n') return;
    if (['p', 'b', 'm'].includes(next)) ph.p = 'm';
    else if (['k', 'g', 'x'].includes(next)) ph.p = 'ng';
  });
  sounding.forEach((ph, i) => {
    const before = sounding[i - 1]?.p;
    const hard = !before || before === '_' || ['m', 'n', 'ng'].includes(before) || (ph.p === 'd' && before === 'l');
    if (!hard && ['b', 'd', 'g'].includes(ph.p)) ph.p += ph.p;
  });
  return phones;
}

function spell(word) {
  return [...word].map(c => LETTER_NAMES[c] || c).join(' ');
}

module.exports = {
  pronounce, connect, SYMBOLS,
  // «PDF», «km»: sin vocales se deletrea
  expand: word => (/[aeiouáéíóúüy]/.test(word) ? word : spell(word)),
  isWhQuestion: text => /^[\s¿¡"«]*(?:[a-záéíóú]+\s)?(?:qué|quién|quiénes|cómo|cuándo|dónde|cuál|cuáles|cuánto|cuánta|cuántos|cuántas)\b/iu.test(text),
};
