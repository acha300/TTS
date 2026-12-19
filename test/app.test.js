const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { STRINGS } = require('../src/renderer/i18n');
const { migrateData } = require('../src/migrate');
const { splitText } = require('../src/renderer/text');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-'));
// APP_EXE permite probar la app ya empaquetada
// colorScheme null: deja que mande el tema de la app
const launch = () => _electron.launch(process.env.APP_EXE
  ? { colorScheme: null, executablePath: process.env.APP_EXE, args: ['--mute-audio', `--user-data-dir=${dir}`] }
  : { colorScheme: null, executablePath: require('electron'), args: [path.join(__dirname, '..'), '--mute-audio', `--user-data-dir=${dir}`] });
let app, page;
const errors = [];
fs.writeFileSync(path.join(dir, 'preferences.json'), JSON.stringify({ language: 'es', theme: 'light' }));

async function open() {
  app = await launch();
  page = await app.firstWindow();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForSelector('#play:enabled');
}
const set = (id, value) => page.evaluate(([id, value]) => {
  document.getElementById(id).value = value;
  document.getElementById(id).dispatchEvent(new Event('input'));
}, [id, value]);
const status = text => page.waitForFunction(
  t => document.getElementById('status').textContent.includes(t), text, { timeout: 30000 });
const exportTo = async name => {
  const file = path.join(dir, name);
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, file);
  await page.click('#export');
  await status('Audio guardado');
  return fs.readFileSync(file);
};

before(open);
after(async () => { await app?.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10 }); });

test('divide el texto sin perder nada', () => {
  const text = 'palabra '.repeat(200) + '\n\nFin. ¿Qué tal? 3.5 euros.';
  const chunks = splitText(text);
  assert.ok(chunks.every(c => c.text.length <= 400));
  assert.equal(chunks.map(c => c.text).join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
});

test('recupera los datos de la app con su nombre anterior, sin pisar los nuevos', () => {
  const [from, to] = ['antes', 'ahora'].map(name => path.join(dir, name));
  fs.mkdirSync(path.join(from, 'Local Storage'), { recursive: true });
  fs.writeFileSync(path.join(from, 'Local Storage', 'datos'), 'mi texto');
  fs.writeFileSync(path.join(from, 'preferences.json'), '{}');
  assert.equal(migrateData(from, to), true);
  assert.equal(fs.readFileSync(path.join(to, 'Local Storage', 'datos'), 'utf8'), 'mi texto');
  fs.writeFileSync(path.join(to, 'Local Storage', 'datos'), 'nuevo');
  assert.equal(migrateData(from, to), false);
  assert.equal(fs.readFileSync(path.join(to, 'Local Storage', 'datos'), 'utf8'), 'nuevo');
  assert.equal(migrateData(path.join(dir, 'nada'), path.join(dir, 'otra')), false);
});

test('los dos idiomas tienen los mismos textos', () => {
  assert.deepEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS.es).sort());
  const vars = s => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const key in STRINGS.es) assert.equal(vars(STRINGS.en[key]), vars(STRINGS.es[key]), key);
});

test('empieza sin texto y con el volumen al 50 %', async () => {
  assert.equal(await page.inputValue('#text'), '');
  assert.equal(await page.getAttribute('#text', 'placeholder'), 'Inserte texto aquí');
  assert.equal(await page.inputValue('#volume'), '0.5');
});

test('lee, pausa, continúa y aplica cambios sin perder el punto', async () => {
  await set('volume', 0);
  await page.fill('#text', 'Uno dos tres cuatro cinco seis. Siete ocho nueve diez.');
  await page.click('#play');
  await page.waitForFunction(() => position >= 8);
  await page.click('#play');
  await page.waitForFunction(() => ctx.state === 'suspended');
  const paused = await page.evaluate(() => position);
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => position), paused);
  await set('pitch', 1.5);
  await page.click('#play');
  await page.waitForFunction(p => position > p, paused);
  await set('rate', 1.5);
  await page.waitForFunction(() => document.querySelector('mark')?.textContent === 'ocho');
  await status('Lectura terminada');
});

test('detiene la lectura', async () => {
  await page.click('#play');
  await page.click('#stop');
  await status('Lectura detenida');
  assert.ok(await page.isVisible('#text'));
});

test('todos los perfiles incluidos generan audio sin saturar', async () => {
  await page.fill('#text', 'Hola a todos. Buenos días.');
  const result = {};
  for (const name of await page.evaluate(() => Object.keys(PRESETS))) {
    await page.selectOption('#profile', 'preset:' + name);
    const wav = await exportTo(`${name}.wav`);
    assert.equal(wav.toString('latin1', 0, 4), 'RIFF');
    const pcm = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length));
    const peak = pcm.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    result[name] = { seconds: +(pcm.length / 24000).toFixed(2), peak };
    assert.ok(peak > 2000, `${name} no suena`);
    // Un pico al máximo significa que la mezcla superó el límite y hubo que bajarla
    assert.ok(peak < 32767, `${name} satura`);
  }
  console.log(result);
  assert.ok(result['Lectura pausada'].seconds > result.Natural.seconds);
});

test('guarda un MP3 válido', async () => {
  await page.selectOption('#profile', 'preset:Natural');
  const mp3 = await exportTo('voz.mp3');
  assert.ok(mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0);
  const seconds = await page.evaluate(async bytes => {
    const c = new OfflineAudioContext(1, 1, 24000);
    return (await c.decodeAudioData(new Uint8Array(bytes).buffer)).duration;
  }, [...mp3]);
  assert.ok(seconds > 1);
});

test('abre archivos UTF-8 y ANSI', async () => {
  for (const encoding of ['utf8', 'latin1']) {
    await page.setInputFiles('#file', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('¿Mañana habrá niños?', encoding) });
    await page.waitForFunction(() => document.getElementById('text').value === '¿Mañana habrá niños?');
    await page.click('#clear');
  }
});

test('conserva texto, perfiles y ajustes al reabrir', async () => {
  await page.fill('#text', 'Texto guardado');
  await set('bass', 7);
  await page.click('#voiceTab');
  await page.click('#saveProfile');
  await page.fill('#profileName', 'Mi voz');
  await page.click('#profileDialog .primary');
  await status('Perfil guardado');
  await app.close();
  await open();
  assert.equal(await page.inputValue('#text'), 'Texto guardado');
  assert.equal(await page.inputValue('#profile'), 'user:Mi voz');
  assert.equal(await page.inputValue('#bass'), '7');
  await page.selectOption('#profile', 'preset:Robot');
  await page.selectOption('#profile', 'user:Mi voz');
  assert.equal(await page.inputValue('#bass'), '7');
  await page.click('#voiceTab');
  await page.click('#deleteProfile');
  await status('Perfil eliminado');
  await page.click('#textTab');
});

test('cambia de idioma y de tema, y los conserva al reabrir', async () => {
  const dark = () => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  assert.equal(await dark(), false);
  await page.fill('#text', 'Uno dos tres cuatro cinco seis siete ocho nueve diez.');
  await set('volume', 0);
  await page.click('#play');
  await page.click('#settingsTab');
  await page.selectOption('#language', 'en');
  assert.equal(await page.textContent('#play'), 'Pause');
  assert.equal(await page.textContent('#status'), 'Reading…');
  await page.click('#stop');
  await page.click('#settingsTab');
  await page.selectOption('#theme', 'dark');
  await page.waitForFunction(() => matchMedia('(prefers-color-scheme: dark)').matches);
  await app.close();
  await open();
  assert.equal(await dark(), true);
  assert.equal(await page.title(), 'TTS');
  assert.equal(await page.textContent('#play'), 'Listen');
  // Ningún texto visible debe quedarse en español, salvo el del usuario
  const visible = await page.evaluate(() => TABS.map(tab => { showTab(tab); return document.body.innerText; }).join('\n'));
  await page.click('#textTab');
  for (const key in STRINGS.es) {
    if (key === 'spanish') continue; // el selector de idioma siempre dice «Español»
    const es = STRINGS.es[key];
    if (es !== STRINGS.en[key] && !es.includes('{')) assert.ok(!visible.split('\n').includes(es), es);
  }
  if (process.env.SCREENSHOT) {
    await page.click('#voiceTab');
    await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-voice.png') });
    await page.click('#soundTab');
    await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-sound.png') });
    await page.click('#textTab');
    await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-text.png') });
  }
  await page.click('#settingsTab');
  await page.selectOption('#language', 'es');
  assert.equal(await page.textContent('#play'), 'Escuchar');
});

test('actualiza el volumen y el texto de ejemplo de versiones anteriores, una sola vez', async () => {
  const stored = await page.evaluate(() => localStorage.getItem(KEY));
  const load = async data => {
    await page.evaluate(d => localStorage.setItem(KEY, JSON.stringify(d)), data);
    await page.reload();
    await page.waitForSelector('#play:enabled');
    return [await page.inputValue('#volume'), await page.inputValue('#text')];
  };
  const text = 'Hola. Esta es tu aplicación TTS. Escribe aquí lo que quieras y pulsa Escuchar.';
  assert.deepEqual(await load({ text, settings: { volume: 1 } }), ['0.5', '']);
  assert.deepEqual(await load({ text: 'Mío', settings: { volume: 0.8 } }), ['0.8', 'Mío']);
  assert.deepEqual(await load({ text: 'Mío', settings: { volume: 1 }, revision: 1 }), ['1', 'Mío']);
  await load(JSON.parse(stored));
});

test('reiniciar la voz recupera los valores originales y conserva las letras', async () => {
  const stored = await page.evaluate(() => localStorage.getItem(KEY));
  await set('rate', 2);
  await set('echo', 0.5);
  await set('v-f0', 300);
  await set('l-duration', 2);
  await page.click('#resetVoice');
  assert.deepEqual(await page.evaluate(() => ['rate', 'echo', 'volume', 'v-f0', 'l-duration', 'profile'].map(id => $(id).value)),
    ['1', '0', '0.5', '120', '2', 'preset:Natural']);
  await page.evaluate(s => localStorage.setItem(KEY, s), stored);
  await page.reload();
  await page.waitForSelector('#play:enabled');
});

test('edita y usa la voz sintética, y la conserva al reabrir', async () => {
  await set('volume', 1);
  await page.fill('#text', 'Zapato.');
  await page.click('#synthTab');
  await page.selectOption('#alphabet', 'es');
  await page.click('#useSynth');
  await page.click('#lettersTab');
  assert.equal(await page.inputValue('#voice'), 'synth:es');
  const original = await exportTo('original.wav');
  assert.ok((await exportTo('igual.wav')).equals(original));
  await set('volume', 0);

  await page.click('#letters [data-letter="z"]');
  await page.selectOption('#sound', 'th');
  await set('l-duration', 2);
  await page.waitForSelector('#letters .edited[data-letter="z"]');
  await page.click('#playWord');
  await page.waitForFunction(() => preview === null);
  await set('volume', 1);
  const edited = await exportTo('editada.wav');
  assert.ok(edited.length > original.length);

  // La lectura resalta las palabras, mueve la onda y aplica los cambios mientras suena
  await page.click('#textTab');
  await page.fill('#text', 'Uno dos tres cuatro cinco seis siete ocho.');
  await page.click('#play');
  await page.waitForFunction(() => document.querySelector('mark')?.textContent === 'tres');
  assert.ok(await page.evaluate(() => Math.max(...meter.levels)) > 0.02);
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-reading.png') });
  await page.click('#synthTab');
  await set('v-f0', 200);
  await page.waitForFunction(() => document.querySelector('mark')?.textContent === 'cinco');
  await status('Lectura terminada');

  await page.selectOption('#baseVoice', 'woman');
  await page.click('#voiceTab');
  await page.click('#saveProfile');
  await page.fill('#profileName', 'Mi sintética');
  await page.click('#profileDialog .primary');
  await status('Perfil guardado: Mi sintética');
  await page.click('#synthTab');
  await page.selectOption('#baseVoice', 'child');
  await page.click('#lettersTab');
  await page.click('#resetAlphabet');
  await page.selectOption('#profile', 'user:Mi sintética');
  assert.equal(await page.inputValue('#v-f0'), '205');
  await app.close();
  await open();
  assert.equal(await page.inputValue('#voice'), 'synth:es');
  await page.click('#synthTab');
  assert.equal(await page.inputValue('#baseVoice'), 'woman');
  await page.click('#lettersTab');
  await page.click('#letters [data-letter="z"]');
  assert.equal(await page.inputValue('#sound'), 'th');
  assert.equal(await page.inputValue('#l-duration'), '2');
  if (process.env.SCREENSHOT) {
    await page.click('#settingsTab');
    await page.selectOption('#theme', 'light');
    await page.click('#synthTab');
    await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-synth.png') });
    await page.click('#lettersTab');
    await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-letters.png') });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(760, 600));
    await page.waitForFunction(() => innerWidth < 770);
    await page.click('#textTab');
    await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-small-text.png') });
    await page.click('#soundTab');
    await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-small-sound.png') });
    await page.click('#lettersTab');
    await page.screenshot({ path: process.env.SCREENSHOT.replace('.png', '-small-letters.png') });
  }
  await page.selectOption('#alphabet', 'en');
  await page.click('#useSynth');
  await page.click('#textTab');
  await page.fill('#text', 'Hello world, this is my voice.');
  await set('volume', 1);
  assert.ok((await exportTo('en.wav')).length > 40000);
});

test('el texto empieza alineado con los botones y nada queda bajo los botones de Windows', async () => {
  for (const [width, height] of [[1180, 800], [760, 600]]) {
    await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), [width, height]);
    await page.waitForFunction(w => Math.abs(innerWidth - w) < 20, width);
    const found = await page.evaluate(() => {
      showTab('text');
      const text = $('text'), left = text.getBoundingClientRect().left + parseFloat(getComputedStyle(text).paddingLeft);
      const covered = TABS.flatMap(tab => {
        showTab(tab);
        return [...document.querySelectorAll('main :is(button, select, h2, label, input, #count)')].filter(el => {
          const box = el.getBoundingClientRect();
          return box.width && box.top < 36 && box.right > innerWidth - 138;
        }).map(el => tab + ':' + (el.id || el.textContent));
      });
      showTab('text');
      return { offset: left - $('open').getBoundingClientRect().left, covered };
    });
    assert.deepEqual(found, { offset: 0, covered: [] });
  }
});

test('sin errores en la ventana', () => assert.deepEqual(errors, []));
