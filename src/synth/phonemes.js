// Cada sonido se describe con sus resonancias (F, en Hz), duración (ms) y fuentes:
// av = cuerdas vocales, ah = aire, af = fricción centrada en nf con ancho nw.
const vowel = (F, ms, to) => ({ type: 'vowel', F, ms, to });
const PLACES = {
  lip: { F: [230, 900, 2300], nf: 1100, nw: 1800, af: 0.035 },
  teeth: { F: [230, 1750, 2700], nf: 4300, nw: 2600, af: 0.06 },
  velar: { F: [230, 0, 0], nf: 0, nw: 700, af: 0.07 }, // depende de la vocal vecina
};
const stop = (place, voiced) => ({ type: 'stop', ...PLACES[place], velar: place === 'velar', voiced, ms: voiced ? 55 : 70 });
const fricative = (F, af, nf, nw, ms, av = 0) => ({ type: 'fricative', F, af, nf, nw, ms, av });

const PHONEMES = {
  // Vocales españolas
  a: vowel([760, 1350, 2500], 92), e: vowel([470, 1900, 2560], 88), i: vowel([290, 2250, 2980], 80),
  o: vowel([480, 930, 2450], 90), u: vowel([320, 730, 2300], 80),
  // Vocales inglesas
  iy: vowel([275, 2290, 3010], 110), ih: vowel([395, 1990, 2550], 80), eh: vowel([540, 1840, 2490], 95),
  ae: vowel([670, 1720, 2420], 130), aa: vowel([740, 1120, 2450], 130), ao: vowel([580, 860, 2420], 130),
  uh: vowel([450, 1050, 2250], 80), uw: vowel([305, 900, 2250], 115), ah: vowel([630, 1210, 2400], 90),
  ax: vowel([500, 1450, 2450], 60), er: vowel([480, 1330, 1690], 115),
  ey: vowel([500, 1870, 2530], 150, [330, 2200, 2800]), ay: vowel([740, 1250, 2500], 170, [370, 2050, 2650]),
  oy: vowel([560, 870, 2430], 180, [370, 2000, 2600]), aw: vowel([740, 1300, 2500], 170, [400, 900, 2300]),
  ow: vowel([530, 1000, 2400], 150, [360, 800, 2300]),

  p: stop('lip', false), t: stop('teeth', false), k: stop('velar', false),
  b: stop('lip', true), d: stop('teeth', true), g: stop('velar', true),
  ch: { type: 'affricate', F: [260, 1900, 2600], af: 0.085, nf: 3200, nw: 1500, ms: 110, av: 0 },
  jh: { type: 'affricate', F: [260, 1900, 2600], af: 0.06, nf: 3000, nw: 1500, ms: 95, av: 0.3 },

  // b, d, g suaves del español entre vocales
  bb: { type: 'sonorant', F: [300, 950, 2300], av: 0.38, ms: 55, bw: 1.6 },
  dd: { type: 'sonorant', F: [320, 1650, 2650], av: 0.36, ms: 50, bw: 1.6 },
  gg: { type: 'sonorant', F: [310, 0, 0], velar: true, av: 0.36, ms: 55, bw: 1.6 },

  f: fricative([300, 1000, 2300], 0.022, 6500, 7000, 95), v: fricative([280, 1000, 2300], 0.012, 6500, 7000, 65, 0.35),
  th: fricative([300, 1400, 2600], 0.02, 7200, 5000, 95), dh: fricative([290, 1400, 2600], 0.008, 6500, 5000, 50, 0.4),
  s: fricative([300, 1700, 2650], 0.065, 6200, 2400, 100), z: fricative([280, 1700, 2650], 0.04, 6200, 2400, 75, 0.25),
  sh: fricative([300, 1900, 2500], 0.085, 3100, 1500, 105), zh: fricative([280, 1900, 2500], 0.05, 3000, 1500, 75, 0.3),
  x: { type: 'fricative', F: [350, 0, 0], velar: true, af: 0.05, nf: 0, nw: 900, ms: 90, av: 0 },
  h: { type: 'breath', ms: 65 },

  m: { type: 'sonorant', F: [270, 1000, 2200], av: 0.42, ms: 70, bw: 2 },
  n: { type: 'sonorant', F: [270, 1600, 2600], av: 0.42, ms: 65, bw: 2 },
  ny: { type: 'sonorant', F: [270, 2150, 2900], av: 0.42, ms: 85, bw: 2 },
  ng: { type: 'sonorant', F: [280, 0, 0], velar: true, av: 0.4, ms: 70, bw: 2 },
  l: { type: 'sonorant', F: [340, 1550, 2750], av: 0.5, ms: 60, bw: 1.2 },
  ll: { type: 'sonorant', F: [370, 950, 2700], av: 0.55, ms: 70, bw: 1.2 },
  rh: { type: 'sonorant', F: [330, 1150, 1600], av: 0.6, ms: 75, bw: 1.2 },
  w: { type: 'sonorant', F: [310, 680, 2250], av: 0.6, ms: 55, bw: 1 },
  j: { type: 'sonorant', F: [280, 2250, 3000], av: 0.6, ms: 50, bw: 1 },
  yy: { type: 'fricative', F: [280, 2150, 2950], af: 0.015, nf: 3300, nw: 1600, ms: 70, av: 0.45 },
  r: { type: 'tap', F: [380, 1500, 2450], ms: 26, count: 1 },
  rr: { type: 'tap', F: [430, 1350, 2350], ms: 24, count: 3 },
};

const isVowel = id => PHONEMES[id]?.type === 'vowel';

module.exports = { PHONEMES, isVowel };
