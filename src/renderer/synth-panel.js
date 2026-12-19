// Panel para editar la voz sintética: valores generales y sonido de cada letra.
settings.synth = normalizeSynth(settings.synth);
const editing = { lang: language, letter: 'a' };
let preview = null;

const UNITS = {
  '%': percent, '±%': signed, dB: decibels,
  Hz: v => v + ' Hz',
  st: v => t('semitones', { n: (v > 0 ? '+' : '') + v }),
};
const alphabetEntry = () => ALPHABETS[editing.lang].find(([letter]) => letter === editing.letter);
const currentLetter = () => normalizeLetter(settings.synth.letters[editing.lang][editing.letter]);

// ---------- Escuchar una muestra ----------

function stopPreview() {
  if (!preview) return;
  preview.close();
  preview = null;
  stopMeter();
}

async function playPreview(request) {
  if (state !== 'idle') return;
  stopPreview();
  const own = preview = new AudioContext();
  const finish = () => { if (preview === own) stopPreview(); };
  try {
    const { audio } = await window.api.synthesize({
      voice: 'synth:' + editing.lang, synth: settings.synth, rate: settings.rate / settings.timbre, pitch: settings.pitch, ...request,
    });
    if (preview !== own) return;
    const buffer = await decodeSpeech(own, audio);
    if (preview !== own) return;
    const node = own.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = settings.timbre;
    const effects = createVoiceChain(own, settings);
    node.connect(effects.input);
    startMeter(own, effects.output);
    node.onended = () => setTimeout(finish, settings.reverb || settings.echo ? 1800 : 100);
    node.start();
  } catch (e) {
    if (preview !== own) return;
    finish();
    setStatus('readError', { error: e.message });
  }
}
const playLetter = () => playPreview({ letter: editing.letter });
const playWord = () => playPreview({ text: alphabetEntry()[1] });

// ---------- Cambios ----------

function synthChanged() {
  const inUse = settings.voice?.startsWith('synth:');
  if (profile.startsWith('user:')) markCustom();
  settingChanged(inUse);
  showSynth();
}

function changeLetter(changes) {
  const value = normalizeLetter({ ...currentLetter(), ...changes });
  const letters = settings.synth.letters[editing.lang];
  if (isDefaultLetter(value)) delete letters[editing.letter];
  else letters[editing.letter] = value;
  synthChanged();
}

for (const p of VOICE_PARAMS) {
  addSlider('voiceValues', 'v-' + p.id, p, value => { settings.synth[p.id] = value; synthChanged(); });
  $('v-' + p.id).onchange = playWord;
}
for (const p of LETTER_PARAMS) {
  addSlider('letterValues', 'l-' + p.id, p, value => changeLetter({ [p.id]: value }));
  $('l-' + p.id).onchange = playLetter;
}

$('wave').onchange = () => { settings.synth.wave = $('wave').value; synthChanged(); playWord(); };
$('baseVoice').onchange = () => {
  const { letters } = settings.synth;
  settings.synth = { ...normalizeSynth(BASE_VOICES[$('baseVoice').value]), letters };
  synthChanged();
  playWord();
};
$('useSynth').onclick = () => {
  settings.voice = $('voice').value = 'synth:' + editing.lang;
  if (profile.startsWith('user:')) markCustom();
  settingChanged(true);
  showSynth();
};
$('alphabet').onchange = () => {
  editing.lang = $('alphabet').value;
  if (!alphabetEntry()) editing.letter = 'a';
  showSynth();
};
$('sound').onchange = () => { changeLetter({ sound: $('sound').value }); playLetter(); };
$('playLetter').onclick = playLetter;
$('playWord').onclick = playWord;
$('resetLetter').onclick = () => { delete settings.synth.letters[editing.lang][editing.letter]; synthChanged(); };
$('resetAlphabet').onclick = () => { settings.synth.letters[editing.lang] = {}; synthChanged(); };

// ---------- Pantalla ----------

const TABS = ['text', 'voice', 'sound', 'synth', 'letters', 'settings'];

function showTab(name) {
  $('synthBar').hidden = name !== 'synth' && name !== 'letters';
  for (const tab of TABS) {
    $(tab + 'Tab').setAttribute('aria-selected', tab === name);
    $(tab + 'Tab').tabIndex = tab === name ? 0 : -1;
    $(tab + 'Panel').hidden = tab !== name;
  }
}
TABS.forEach((name, i) => {
  $(name + 'Tab').onclick = () => showTab(name);
  $(name + 'Tab').onkeydown = e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = TABS[(i + step + TABS.length) % TABS.length];
    showTab(next);
    $(next + 'Tab').focus();
  };
});

function showLetters() {
  const edited = settings.synth.letters[editing.lang];
  const keys = ALPHABETS[editing.lang].map(([letter]) => {
    const key = document.createElement('button');
    key.textContent = letter;
    key.dataset.letter = letter;
    key.setAttribute('aria-pressed', letter === editing.letter);
    if (edited[letter]) { key.className = 'edited'; key.title = t('editedLetter'); }
    key.onclick = () => {
      editing.letter = letter;
      showSynth();
      $('letters').querySelector(`[data-letter="${letter}"]`).focus();
      playLetter();
    };
    return key;
  });
  $('letters').replaceChildren(...keys);
}

// Los textos de las listas cambian con el idioma; el resto, con cada ajuste
function fillSynth() {
  $('wave').replaceChildren(...WAVES.map(w => new Option(t('w_' + w), w)));
  const custom = new Option(t('custom'), '');
  custom.hidden = true;
  $('baseVoice').replaceChildren(custom, ...Object.keys(BASE_VOICES).map(b => new Option(t('b_' + b), b)));
  const group = (label, sounds) => {
    const g = document.createElement('optgroup');
    g.label = label;
    g.append(...sounds.map(([id, word]) => new Option(t('soundAsIn', { word }), id)));
    return g;
  };
  $('sound').replaceChildren(new Option(t('soundAuto'), ''), new Option(t('soundNone'), 'none'),
    group(t('vowels'), SOUNDS.vowels), group(t('consonants'), SOUNDS.consonants));
  showSynth();
}

function showSynth() {
  const { synth } = settings;
  const show = (prefix, params, values) => {
    for (const p of params) {
      $(prefix + p.id).value = values[p.id];
      paintSlider(prefix + p.id, ['±%', 'dB', 'st'].includes(p.unit) ? p.value : p.min);
      $(prefix + p.id + 'Out').textContent = UNITS[p.unit](values[p.id]);
    }
  };
  show('v-', VOICE_PARAMS, synth);
  $('wave').value = synth.wave;
  $('baseVoice').value = Object.keys(BASE_VOICES).find(name => {
    const base = normalizeSynth(BASE_VOICES[name]);
    return base.wave === synth.wave && VOICE_PARAMS.every(p => base[p.id] === synth[p.id]);
  }) || '';

  const letter = currentLetter();
  show('l-', LETTER_PARAMS, letter);
  $('alphabet').value = editing.lang;
  $('sound').value = letter.sound;
  $('letterTitle').textContent = t('letterTitle', { letter: editing.letter });
  $('playWord').textContent = t('playWord', { word: alphabetEntry()[1] });
  showLetters();

  const inUse = settings.voice === 'synth:' + editing.lang;
  $('useSynth').textContent = t(inUse ? 'synthInUse' : 'useSynth');
  const busy = state === 'exporting';
  $('useSynth').disabled = busy || inUse;
  $('resetLetter').disabled = busy || isDefaultLetter(letter);
  $('resetAlphabet').disabled = busy || !Object.keys(synth.letters[editing.lang]).length;
  // Durante una lectura los cambios se oyen en el propio texto
  $('playLetter').disabled = $('playWord').disabled = state !== 'idle';
}
