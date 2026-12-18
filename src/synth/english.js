// Pronunciación del inglés: diccionario CMU y, para palabras desconocidas, reglas sencillas.
const ARPA = {
  AA: 'aa', AE: 'ae', AH: 'ah', AO: 'ao', AW: 'aw', AY: 'ay', B: 'b', CH: 'ch', D: 'd', DH: 'dh', EH: 'eh', ER: 'er', EY: 'ey',
  F: 'f', G: 'g', HH: 'h', IH: 'ih', IY: 'iy', JH: 'jh', K: 'k', L: 'll', M: 'm', N: 'n', NG: 'ng', OW: 'ow', OY: 'oy', P: 'p',
  R: 'rh', S: 's', SH: 'sh', T: 't', TH: 'th', UH: 'uh', UW: 'uw', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'zh',
};
const VOWELS = new Set(['aa', 'ae', 'ah', 'ax', 'ao', 'aw', 'ay', 'eh', 'er', 'ey', 'ih', 'iy', 'ow', 'oy', 'uh', 'uw']);
const UNSTRESSED = new Set(('a an the of to and or in on at is are was be for from with as that it its he she we you they his her '
  + 'my your our can will but if').split(' '));
const SYMBOLS = { '%': 'percent', '&': 'and', $: 'dollars', '€': 'euros', '+': 'plus', '=': 'equals', '@': 'at' };

// Letras con las que suele escribirse cada sonido, para saber qué letra lo produce
const SPELLING = {
  aa: 'oa', ae: 'a', ah: 'uoaei', ax: 'aeiou', ao: 'oau', aw: 'o', ay: 'iy', eh: 'ea', er: 'eiuo', ey: 'ae', ih: 'iey', iy: 'eiy',
  ow: 'o', oy: 'o', uh: 'ou', uw: 'uoe', b: 'b', ch: 'ct', d: 'd', dh: 't', f: 'fpg', g: 'g', h: 'hw', jh: 'jgd', k: 'ckqx', ll: 'l',
  m: 'm', n: 'nk', ng: 'n', p: 'p', rh: 'rw', s: 'scxz', sh: 'stc', t: 'td', th: 't', v: 'vf', w: 'wuo', j: 'yui', z: 'zsx', zh: 'sgz',
};
const DIGRAPHS = { ch: ['ch', 'k', 'sh'], sh: ['sh'], th: ['th', 'dh', 't'], ng: ['ng'] };

const GRAPHEMES = [
  ['tion', 'sh ax n'], ['sion', 'zh ax n'], ['igh', 'ay'], ['tch', 'ch'], ['dge', 'jh'],
  ['ch', 'ch'], ['sh', 'sh'], ['th', 'th'], ['ph', 'f'], ['wh', 'w'], ['ck', 'k'], ['ng', 'ng'], ['qu', 'k w'], ['gh', 'g'],
  ['ee', 'iy'], ['ea', 'iy'], ['oo', 'uw'], ['ou', 'aw'], ['ow', 'ow'], ['oi', 'oy'], ['oy', 'oy'], ['ai', 'ey'], ['ay', 'ey'],
  ['au', 'ao'], ['aw', 'ao'], ['ew', 'uw'], ['er', 'er'], ['ir', 'er'], ['ur', 'er'], ['ar', 'aa rh'], ['or', 'ao rh'],
  ['a', 'ae'], ['b', 'b'], ['c', 'k'], ['d', 'd'], ['e', 'eh'], ['f', 'f'], ['g', 'g'], ['h', 'h'], ['i', 'ih'], ['j', 'jh'],
  ['k', 'k'], ['l', 'll'], ['m', 'm'], ['n', 'n'], ['o', 'aa'], ['p', 'p'], ['q', 'k'], ['r', 'rh'], ['s', 's'], ['t', 't'],
  ['u', 'ah'], ['v', 'v'], ['w', 'w'], ['x', 'k s'], ['y', 'j'], ['z', 'z'],
];
const LONG = { a: 'ey', e: 'iy', i: 'ay', o: 'ow', u: 'uw', y: 'ay' };

let dictionary = null;
async function load() {
  dictionary ??= (await import('cmu-pronouncing-dictionary')).dictionary;
}
const lookup = word => (Object.hasOwn(dictionary, word) ? dictionary[word] : null);

function guess(word) {
  const out = [];
  let i = 0;
  while (i < word.length) {
    const c = word[i];
    if (c === word[i + 1] && !'aeiou'.includes(c)) { i++; continue; }
    if (c === 'e' && i === word.length - 1 && out.some(p => VOWELS.has(p))) break;
    if (LONG[c] && /^[^aeiouywx]e$/.test(word.slice(i + 1))) { out.push(LONG[c]); i++; continue; }
    if (c === 'y' && i > 0) { out.push(i === word.length - 1 ? 'iy' : 'ih'); i++; continue; }
    if (c === 'c' && /[eiy]/.test(word[i + 1] || '')) { out.push('s'); i++; continue; }
    const rule = GRAPHEMES.find(([g]) => word.startsWith(g, i));
    if (rule) out.push(...rule[1].split(' '));
    i += rule ? rule[0].length : 1;
  }
  const first = out.findIndex(p => VOWELS.has(p));
  return out.map((p, k) => ({ p, stress: k === first }));
}

function fromDictionary(entry) {
  return entry.split(' ').map(symbol => {
    const name = symbol.replace(/\d/, '');
    const level = symbol.match(/\d/)?.[0];
    return { p: name === 'AH' && level === '0' ? 'ax' : ARPA[name], stress: level === '1' };
  });
}

// Reparte los sonidos entre las letras con el menor coste posible
function align(word, phones) {
  const fit = (p, c) => (SPELLING[p].includes(c) ? SPELLING[p].indexOf(c) * 0.1 : VOWELS.has(p) === 'aeiouy'.includes(c) ? 1.5 : 4);
  const skip = (from, to) => {
    let cost = 0;
    for (let k = from; k < to; k++) cost += 'aeiouyh'.includes(word[k]) || word[k] === word[k - 1] ? 0.3 : 1;
    return cost;
  };
  let row = [...word].map((c, j) => ({ cost: fit(phones[0].p, c) + skip(0, j), path: [j] }));
  for (const { p } of phones.slice(1)) {
    row = [...word].map((c, j) => {
      let best = null;
      for (let k = 0; k <= j; k++) {
        const cost = row[k].cost + (k === j ? 0.8 : skip(k + 1, j));
        if (!best || cost < best.cost) best = { cost, path: row[k].path };
      }
      return { cost: best.cost + fit(p, c), path: [...best.path, j] };
    });
  }
  let best = row[0];
  row.forEach((r, j) => { if (r.cost + skip(j + 1, word.length) < best.cost + skip(best.path.at(-1) + 1, word.length)) best = r; });
  return best.path;
}

function pronounce(original) {
  const word = original.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'");
  const entry = lookup(word);
  let phones;
  if (entry) phones = fromDictionary(entry);
  else {
    const stem = word.replace(/'s$/, '');
    phones = lookup(stem) ? fromDictionary(lookup(stem)) : guess(stem.replace(/[^a-z]/g, ''));
    if (stem !== word && phones.length) phones.push({ p: 'z' });
  }
  if (!phones.length) return [];
  const letters = word.replace(/[^a-z]/g, '');
  const path = align(letters, phones);
  return phones.map((ph, i) => {
    const j = path[i];
    const pair = [letters.slice(j, j + 2), letters.slice(Math.max(0, j - 1), j + 1)].find(d => DIGRAPHS[d]?.includes(ph.p));
    const vowel = VOWELS.has(ph.p);
    return { p: ph.p, letter: pair || letters[j], vowel, nucleus: vowel, stress: !!ph.stress && !UNSTRESSED.has(word) };
  });
}

// «water»: la t entre vocales, ante sílaba débil, suena como una r suave
function connect(phones) {
  phones.forEach((ph, i) => {
    if (ph.p === 't' && phones[i - 1]?.vowel && phones[i + 1]?.vowel && !phones[i + 1].stress && phones[i + 1].word === ph.word) ph.p = 'r';
  });
  return phones;
}

module.exports = {
  load, pronounce, connect, SYMBOLS,
  expand: word => (word.length > 1 && !/[aeiouy]/.test(word) && !lookup(word) ? [...word].join(' ') : word),
  isWhQuestion: text => /^[\s"“]*(?:who|what|when|where|why|how|which|whose)\b/i.test(text),
};
