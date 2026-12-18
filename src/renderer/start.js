// Arranque: se carga al final, cuando todas las partes están listas.
$('text').value = saved.text ?? t('sample');
$('language').value = language;
$('theme').value = theme;
message = ['loadingVoices', {}];
applyLanguage();
showSettings();
loadVoices();
