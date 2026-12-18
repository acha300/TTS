const $ = id => document.getElementById(id);
const KEY = 'texto-a-voz'; // nombre anterior de la app: cambiarlo perdería los datos guardados
const EXPORT_RATE = 24000;
let { language, theme } = window.api.preferences;
const t = (key, vars) => translate(language, key, vars);

const times = v => v.toFixed(2).replace(/0$/, '') + '×';
const percent = v => Math.round(v * 100) + '%';
const decibels = v => (v > 0 ? '+' : '') + v + ' dB';
const signed = v => (v > 1 ? '+' : '') + Math.round((v - 1) * 100) + '%';

// synth: cambia la voz generada; el resto se aplica al instante mientras suena
const CONTROLS = [
  { id: 'rate', group: 'speech', min: 0.5, max: 3, step: 0.05, show: times, synth: true },
  { id: 'pitch', group: 'speech', min: 0, max: 2, step: 0.05, show: signed, synth: true },
  { id: 'timbre', group: 'speech', min: 0.7, max: 1.4, step: 0.02, show: signed, synth: true },
  { id: 'pause', group: 'speech', min: 0, max: 2, step: 0.1, show: v => v.toFixed(1) + ' s' },
  { id: 'volume', group: 'sound', min: 0, max: 1, step: 0.05, show: percent },
  { id: 'bass', group: 'sound', min: -12, max: 12, step: 1, show: decibels },
  { id: 'treble', group: 'sound', min: -12, max: 12, step: 1, show: decibels },
  { id: 'reverb', group: 'sound', min: 0, max: 1, step: 0.05, show: percent },
  { id: 'echo', group: 'sound', min: 0, max: 1, step: 0.05, show: percent },
  { id: 'robot', group: 'sound', min: 0, max: 1, step: 0.05, show: percent },
];
const DEFAULTS = { rate: 1, pitch: 1, timbre: 1, pause: 0.3, volume: 0.5, bass: 0, treble: 0, reverb: 0, echo: 0, robot: 0, phone: false };
// Los nombres se guardan tal cual; i18n.js tiene su traducción
const PRESETS = {
  Natural: {},
  Narrador: { rate: 0.9, pitch: 0.9, timbre: 0.94, pause: 0.6, bass: 4, reverb: 0.05 },
  Locutor: { rate: 1.1, pitch: 0.95, timbre: 0.96, pause: 0.2, bass: 5, treble: 4 },
  'Lectura pausada': { rate: 0.75, pause: 1 },
  Gigante: { rate: 0.8, pitch: 0.5, timbre: 0.74, bass: 6, reverb: 0.15 },
  Duende: { rate: 1.15, pitch: 1.4, timbre: 1.36 },
  Robot: { pitch: 0.7, robot: 0.8, treble: 3 },
  Teléfono: { phone: true },
  Catedral: { rate: 0.85, pause: 0.9, reverb: 0.7 },
  Montaña: { rate: 0.85, pause: 1.2, echo: 0.7 },
};

let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const settings = { ...DEFAULTS, ...saved.settings };
// El volumen inicial pasó del 100 % al 50 %: se aplica una vez a quien no lo había tocado
if (!saved.revision && settings.volume === 1) settings.volume = DEFAULTS.volume;
const profiles = saved.profiles || {};
let profile = saved.profile || 'preset:Natural';
let voices = [];

let state = 'idle';     // idle | playing | paused | exporting
let session = 0;        // invalida lecturas y exportaciones canceladas
let position = 0;       // carácter donde va la lectura
let stale = false;      // en pausa se cambió algo que obliga a regenerar la voz
let message = ['', {}]; // último estado mostrado, para traducirlo al cambiar de idioma
let ctx = null, chain = null, source = null, restartTimer = null;

function save() {
  localStorage.setItem(KEY, JSON.stringify({ text: $('text').value, settings, profiles, profile, revision: 1 }));
}

// ---------- Lectura ----------

function synthesize(text) {
  // El timbre se logra cambiando la velocidad del audio; aquí se compensa para no alterar el ritmo
  return window.api.synthesize({
    text, voice: settings.voice, rate: settings.rate / settings.timbre, pitch: settings.pitch,
    synth: settings.voice.startsWith('synth:') ? settings.synth : undefined,
  });
}

function highlight(start, end) {
  const text = $('text').value;
  const mark = document.createElement('mark');
  mark.textContent = text.slice(start, end);
  const reader = $('reader');
  reader.replaceChildren(text.slice(0, start), mark, text.slice(end));
  const r = reader.getBoundingClientRect(), m = mark.getBoundingClientRect();
  if (m.top < r.top + 20 || m.bottom > r.bottom - 20) reader.scrollTop += m.top - r.top - r.height / 3;
}

function setStatus(key, vars = {}) {
  message = [key, vars];
  $('status').textContent = key && t(key, vars);
}

function setState(next, key = '', vars = {}) {
  state = next;
  document.body.dataset.state = next;
  const reading = next === 'playing' || next === 'paused';
  $('text').hidden = reading;
  $('reader').hidden = !reading;
  $('text').readOnly = next === 'exporting';
  $('play').textContent = t(next === 'playing' ? 'pause' : next === 'paused' ? 'resume' : 'play');
  $('play').disabled = next === 'exporting' || !voices.length;
  $('stop').textContent = t(next === 'exporting' ? 'cancel' : 'stop');
  $('stop').disabled = next === 'idle';
  $('export').disabled = next !== 'idle' || !voices.length;
  $('open').disabled = $('clear').disabled = next !== 'idle';
  // El audio guardado debe salir con los ajustes que había al empezar
  for (const el of document.querySelectorAll('.settings :is(select, input, button)')) el.disabled = next === 'exporting';
  if (next !== 'exporting') updateProfileButtons();
  showSynth();
  setStatus(key, vars);
}

function halt() {
  session++;
  stopPreview();
  clearTimeout(restartTimer);
  if (source) { source.onended = null; try { source.stop(); } catch {} source = null; }
  if (ctx) { ctx.close(); ctx = null; chain = null; }
  stopMeter();
}

async function playFrom(from) {
  halt();
  const id = session;
  const chunks = splitText($('text').value, from);
  stale = false;
  position = from;
  ctx = new AudioContext();
  chain = createVoiceChain(ctx, settings);
  startMeter(ctx, chain.output);
  setState('playing', 'reading');
  if (chunks[0]) highlight(chunks[0].start, chunks[0].start + chunks[0].text.trimEnd().length);
  const prepare = async chunk => {
    const { audio, words } = await synthesize(chunk.text);
    if (id !== session) return null;
    return { buffer: await decodeSpeech(ctx, audio), words };
  };
  try {
    let next = chunks[0] && prepare(chunks[0]);
    for (let i = 0; i < chunks.length; i++) {
      const speech = await next;
      if (id !== session) return;
      if (chunks[i + 1]) { next = prepare(chunks[i + 1]); next.catch(() => {}); }
      await playChunk(id, chunks[i], speech, i ? chunks[i - 1].pause * settings.pause : 0);
      if (id !== session) return;
    }
    // Deja terminar la cola del eco y la reverberación
    await playSilence(settings.reverb || settings.echo ? 1.8 : 0.1);
    if (id !== session) return;
    halt();
    position = 0;
    setState('idle', 'finished');
  } catch (e) {
    if (id !== session) return;
    halt();
    position = 0;
    setState('idle', 'readError', { error: e.message });
  }
}

// Usa el reloj del audio para que la pausa también detenga la espera
function playSilence(seconds) {
  return new Promise(resolve => {
    source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
    source.connect(ctx.destination);
    source.onended = resolve;
    source.start();
  });
}

function playChunk(id, chunk, { buffer, words }, delay) {
  return new Promise(resolve => {
    const startAt = ctx.currentTime + delay;
    const speed = settings.timbre;
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    source.connect(chain.input);
    source.onended = resolve;
    source.start(startAt);
    let shown = -1;
    const follow = () => {
      if (id !== session) return;
      const elapsed = (ctx.currentTime - startAt) * speed;
      const at = words.findLastIndex(w => w.time <= elapsed);
      if (at >= 0 && at !== shown) {
        shown = at;
        position = chunk.start + words[at].start;
        highlight(position, chunk.start + words[at].end);
      }
      if (elapsed < buffer.duration) requestAnimationFrame(follow);
    };
    follow();
  });
}

function hasText() {
  if (/[\p{L}\p{N}]/u.test($('text').value)) return true;
  setStatus('noText');
  showTab('text');
  $('text').focus();
  return false;
}

$('play').onclick = () => {
  if (state === 'playing') {
    setState('paused', 'paused');
    ctx.suspend();
  } else if (state === 'paused') {
    if (stale) { playFrom(position); return; }
    setState('playing', 'reading');
    ctx.resume();
  } else if (state === 'idle' && hasText()) playFrom(0);
};

$('stop').onclick = () => {
  const exporting = state === 'exporting';
  halt();
  position = 0;
  setState('idle', exporting ? 'saveCancelled' : 'stopped');
};

document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key === 'Enter' && !$('play').disabled && !$('profileDialog').open) {
    e.preventDefault();
    $('play').click();
  }
});

// ---------- Guardar audio ----------

$('export').onclick = async () => {
  if (!hasText()) return;
  halt();
  const id = session;
  setState('exporting', 'chooseFile');
  try {
    const target = await window.api.chooseExport();
    if (id !== session) return;
    if (!target) { setState('idle'); return; }
    const chunks = splitText($('text').value);
    const decoder = new OfflineAudioContext(1, 1, EXPORT_RATE);
    const parts = [];
    let time = 0;
    for (let i = 0; i < chunks.length; i++) {
      setStatus('generating', { percent: Math.round(i / chunks.length * 100) });
      const { audio } = await synthesize(chunks[i].text);
      if (id !== session) return;
      const buffer = await decodeSpeech(decoder, audio);
      parts.push({ buffer, time });
      time += buffer.duration / settings.timbre + chunks[i].pause * settings.pause;
    }
    setStatus('applyingEffects');
    const last = parts[parts.length - 1];
    const end = last.time + last.buffer.duration / settings.timbre + (settings.reverb || settings.echo ? 2.5 : 0.1);
    const offline = new OfflineAudioContext(1, Math.ceil(end * EXPORT_RATE), EXPORT_RATE);
    const effects = createVoiceChain(offline, settings);
    for (const part of parts) {
      const node = offline.createBufferSource();
      node.buffer = part.buffer;
      node.playbackRate.value = settings.timbre;
      node.connect(effects.input);
      node.start(part.time);
    }
    const pcm = toPcm16((await offline.startRendering()).getChannelData(0));
    if (id !== session) return;
    setStatus('creatingFile', { name: target.name });
    const bytes = target.format === 'wav'
      ? encodeWav(pcm, EXPORT_RATE)
      : await encodeMp3(pcm, EXPORT_RATE, () => id !== session);
    if (id !== session) return;
    await window.api.writeExport(bytes);
    if (id === session) setState('idle', 'audioSaved', { name: target.name });
  } catch (e) {
    if (id === session) setState('idle', 'saveError', { error: e.message });
  }
};

// ---------- Ajustes y perfiles ----------

function settingChanged(needsSynth) {
  chain?.update(settings);
  save();
  if (!needsSynth) return;
  if (state === 'paused') stale = true;
  if (state !== 'playing') return;
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    if (state === 'playing') playFrom(position);
    else if (state === 'paused') stale = true;
  }, 250);
}

// Rellena el deslizador desde su valor neutro, para ver de un vistazo qué se ha cambiado
function paintSlider(id, neutral) {
  const { value, min, max, style } = $(id);
  const at = v => (v - min) / (max - min) * 100;
  style.setProperty('--from', Math.min(at(neutral), at(value)) + '%');
  style.setProperty('--to', Math.max(at(neutral), at(value)) + '%');
}
const neutralOf = c => (c.show === signed || c.show === decibels ? DEFAULTS[c.id] : c.min);

function showSettings() {
  for (const c of CONTROLS) {
    $(c.id).value = settings[c.id];
    paintSlider(c.id, neutralOf(c));
    $(c.id + 'Out').textContent = c.show(+settings[c.id]);
  }
  $('phone').checked = settings.phone;
  if (voices.some(v => v.id === settings.voice)) $('voice').value = settings.voice;
}

function addSlider(container, id, { min, max, step }, onInput, text = id) {
  const box = document.createElement('div');
  box.className = 'slider';
  box.innerHTML = `<div class="head"><label for="${id}" data-i18n="${text}"></label><output id="${id}Out" for="${id}"></output></div>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}">`;
  $(container).append(box);
  $(id).oninput = () => onInput(+$(id).value);
}

for (const c of CONTROLS) {
  addSlider(c.group + 'Controls', c.id, c, value => {
    settings[c.id] = value;
    $(c.id + 'Out').textContent = c.show(value);
    paintSlider(c.id, neutralOf(c));
    markCustom();
    settingChanged(c.synth);
  }, 'c_' + c.id);
}
$('phone').onchange = () => { settings.phone = $('phone').checked; markCustom(); settingChanged(false); };
$('voice').onchange = () => {
  settings.voice = $('voice').value;
  if (profile.startsWith('user:')) markCustom();
  settingChanged(true);
  showSynth();
};

function updateProfileButtons() { $('deleteProfile').disabled = !profile.startsWith('user:'); }

function fillProfiles() {
  const group = (label, kind, names, show = n => n) => {
    const g = document.createElement('optgroup');
    g.label = label;
    g.append(...names.map(n => new Option(show(n), kind + ':' + n)));
    return g;
  };
  const mine = Object.keys(profiles).sort((a, b) => a.localeCompare(b));
  const custom = new Option(t('custom'), 'custom');
  custom.hidden = true;
  $('profile').replaceChildren(custom, group(t('builtIn'), 'preset', Object.keys(PRESETS), n => t('p_' + n)));
  if (mine.length) $('profile').append(group(t('mine'), 'user', mine));
  $('profile').value = profile;
  if (!$('profile').value) $('profile').value = profile = 'custom';
  updateProfileButtons();
}

function markCustom() { profile = 'custom'; $('profile').value = 'custom'; updateProfileButtons(); }

$('profile').onchange = () => {
  profile = $('profile').value;
  const name = profile.slice(profile.indexOf(':') + 1);
  const voice = settings.voice;
  Object.assign(settings, DEFAULTS, profile.startsWith('user:') ? structuredClone(profiles[name]) : PRESETS[name]);
  settings.synth = normalizeSynth(settings.synth);
  if (!voices.some(v => v.id === settings.voice)) settings.voice = voice;
  showSettings();
  showSynth();
  updateProfileButtons();
  settingChanged(true);
};
$('resetVoice').onclick = () => {
  const { letters } = settings.synth;
  Object.assign(settings, DEFAULTS, { synth: { ...normalizeSynth(), letters } });
  profile = $('profile').value = 'preset:Natural';
  showSettings();
  showSynth();
  updateProfileButtons();
  settingChanged(true);
  setStatus('voiceReset');
};
$('saveProfile').onclick = () => {
  $('profileName').value = profile.startsWith('user:') ? profile.slice(5) : '';
  $('profileDialog').returnValue = '';
  $('profileDialog').showModal();
};
$('profileDialog').onclose = () => {
  const name = $('profileName').value.trim();
  if ($('profileDialog').returnValue !== 'save' || !name) return;
  profiles[name] = structuredClone(settings);
  profile = 'user:' + name;
  fillProfiles();
  save();
  setStatus('profileSaved', { name });
};
$('deleteProfile').onclick = () => {
  const name = profile.slice(5);
  delete profiles[name];
  profile = 'custom';
  fillProfiles();
  save();
  setStatus('profileDeleted', { name });
};

// ---------- Voces ----------

async function loadVoices() {
  const ids = list => list.map(v => v.id).sort().join('\n');
  try {
    const list = await window.api.voices();
    if (list.length && ids(list) === ids(voices)) return;
    voices = list;
  } catch (e) {
    setStatus('voicesError', { error: e.message });
    return;
  }
  fillVoices();
  if (state === 'idle') setState('idle');
}

function fillVoices() {
  if (!voices.length) return;
  const names = new Intl.DisplayNames([language], { type: 'language' });
  const synthetic = v => v.id.startsWith('synth:');
  const label = v => `${synthetic(v) ? t('synthVoice') : v.name.replace('Microsoft ', '')}, ${names.of(v.lang)}`;
  const order = v => (v.lang.startsWith(language) ? 0 : 1);
  voices.sort((a, b) => order(a) - order(b) || label(a).localeCompare(label(b)));
  const windows = voices.filter(v => !synthetic(v));
  const group = (key, list) => {
    const g = document.createElement('optgroup');
    g.label = t(key);
    g.append(...list.map(v => new Option(label(v), v.id)));
    return g;
  };
  $('voice').replaceChildren(group('synthGroup', voices.filter(synthetic)));
  if (windows.length) $('voice').append(group('windowsGroup', windows));
  if (!voices.some(v => v.id === settings.voice)) settings.voice = (windows[0] || voices[0]).id;
  $('voice').value = settings.voice;
}
$('addVoices').onclick = () => window.api.openVoiceSettings();
// Al volver de la configuración de Windows aparecen las voces nuevas
window.addEventListener('focus', () => { if (state === 'idle') loadVoices(); });

// ---------- Texto ----------

function textChanged() {
  showCount();
  save();
}
function showCount() {
  const text = $('text').value;
  const words = (text.match(/\S+/g) || []).length;
  $('count').textContent = t(words === 1 ? 'countOne' : 'count', { words, chars: text.length });
}
$('text').oninput = textChanged;
$('clear').onclick = () => { $('text').value = ''; textChanged(); $('text').focus(); };
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  const bytes = await file.arrayBuffer();
  $('file').value = '';
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder('windows-1252').decode(bytes); }
  $('text').value = text;
  textChanged();
  setStatus('fileOpened', { name: file.name });
};

// ---------- Idioma y tema ----------

function applyLanguage() {
  document.documentElement.lang = language;
  document.title = t('title');
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const name of ['placeholder', 'title', 'aria-label']) {
    for (const el of document.querySelectorAll(`[data-i18n-${name}]`)) el.setAttribute(name, t(el.getAttribute('data-i18n-' + name)));
  }
  fillProfiles();
  fillVoices();
  fillSynth();
  showCount();
  setState(state, ...message);
}
$('language').onchange = () => {
  language = $('language').value;
  window.api.setPreferences({ language });
  applyLanguage();
};
$('theme').onchange = () => {
  theme = $('theme').value;
  window.api.setPreferences({ theme });
};

