// Arranque: se carga al final, cuando todas las partes están listas.
// Las versiones anteriores traían un texto de ejemplo: si nadie lo cambió, se quita
const OLD_SAMPLES = [
  'Hola. Esta es tu aplicación de texto a voz. Escribe aquí lo que quieras y pulsa Escuchar.',
  'Hola. Esta es tu aplicación TTS. Escribe aquí lo que quieras y pulsa Escuchar.',
  'Hello. This is your text to speech app. Type whatever you like here and press Listen.',
  'Hello. This is your TTS app. Type whatever you like here and press Listen.',
];
$('text').value = OLD_SAMPLES.includes(saved.text) ? '' : saved.text ?? '';
$('language').value = language;
$('theme').value = theme;
message = ['loadingVoices', {}];
applyLanguage();
showSettings();
loadVoices();
