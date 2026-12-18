// Convierte cifras en palabras, en español e inglés.
const ES_SMALL = ('cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete '
  + 'dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve').split(' ');
const ES_TENS = '- - - treinta cuarenta cincuenta sesenta setenta ochenta noventa'.split(' ');
const ES_HUNDREDS = '- ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos'.split(' ');
const EN_SMALL = ('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen '
  + 'eighteen nineteen').split(' ');
const EN_TENS = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

function spanish(n) {
  if (n < 30) return ES_SMALL[n];
  if (n < 100) return ES_TENS[Math.floor(n / 10)] + (n % 10 ? ' y ' + ES_SMALL[n % 10] : '');
  if (n === 100) return 'cien';
  const join = (head, rest) => (rest ? head + ' ' + spanish(rest) : head);
  const short = k => spanish(k).replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  if (n < 1000) return join(ES_HUNDREDS[Math.floor(n / 100)], n % 100);
  if (n < 1e6) return join(n < 2000 ? 'mil' : short(Math.floor(n / 1000)) + ' mil', n % 1000);
  return join(n < 2e6 ? 'un millón' : short(Math.floor(n / 1e6)) + ' millones', n % 1e6);
}

function english(n) {
  if (n < 20) return EN_SMALL[n];
  if (n < 100) return EN_TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + EN_SMALL[n % 10] : '');
  const join = (head, rest) => (rest ? head + ' ' + english(rest) : head);
  if (n < 1000) return join(EN_SMALL[Math.floor(n / 100)] + ' hundred', n % 100);
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1000, 'thousand']]) {
    if (n >= size) return join(`${english(Math.floor(n / size))} ${name}`, n % size);
  }
}

// token: solo cifras, puntos y comas. Ej.: «1.234», «1,000», «3.5», «2,75»
function numberToWords(token, lang) {
  const say = lang === 'es' ? spanish : english;
  const digits = s => [...s].map(d => say(+d)).join(' ');
  const whole = s => (s.length > 12 || (s.length > 1 && s[0] === '0') ? digits(s) : say(+s));
  if (/^\d{1,3}(\.\d{3})+$/.test(token) || /^\d{1,3}(,\d{3})+$/.test(token)) return whole(token.replace(/[.,]/g, ''));
  const decimal = token.match(/^(\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)([.,])(\d+)$/);
  if (decimal) {
    const mark = lang === 'en' ? 'point' : decimal[2] === ',' ? 'coma' : 'punto';
    return `${whole(decimal[1].replace(/[.,]/g, ''))} ${mark} ${digits(decimal[3])}`;
  }
  return token.split(/[.,]/).filter(Boolean).map(whole).join(' ');
}

module.exports = { numberToWords };
