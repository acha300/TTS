// Divide el texto en frases para empezar a hablar enseguida y controlar las pausas.
const MAX_CHUNK = 400;

function splitText(text, from = 0) {
  const out = [];
  let start = from;
  while (start < text.length) {
    let end = Math.min(start + MAX_CHUNK, text.length);
    const piece = text.slice(start, end);
    const sentence = piece.match(/^[\s\S]*?(?:[.!?…]+["»”)]*\s+|\n+)/);
    let pause = 1; // 0 = corte a mitad de frase, 1 = frase, 2 = párrafo
    if (sentence) {
      end = start + sentence[0].length;
      if (/\n\s*$/.test(sentence[0])) pause = 2;
    } else if (end < text.length) {
      const space = piece.search(/\s\S*$/);
      if (space > 0) end = start + space + 1;
      pause = 0;
    }
    const chunk = text.slice(start, end);
    if (/[\p{L}\p{N}]/u.test(chunk)) out.push({ start, text: chunk, pause });
    start = end;
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { splitText };
