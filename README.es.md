# TTS

[English](README.md)

Aplicación de escritorio para Windows 10 y 11 que lee texto en voz alta y lo guarda como MP3 o WAV. Usa las voces instaladas en Windows o una voz totalmente sintética y editable, funciona sin internet y no envía el texto a ningún sitio.

## Opciones de voz

- **Forma de hablar:** voz, velocidad, tono, timbre y pausa entre frases.
- **Sonido:** volumen, graves, agudos, reverberación, eco, efecto robot y sonido de teléfono.
- **Perfiles:** diez incluidos y los que guardes tú.

- **Voz sintética:** generada desde cero, en español e inglés. En su pestaña se editan el tono base, la entonación, el tipo de onda y otros valores, y también el sonido, la duración o el tono de cada letra.

La interfaz está en español e inglés, con tema claro, oscuro o el de Windows; ambos se eligen en **Configuración**.

Para tener más voces, pulsa «Añadir voces de Windows» e instala las que quieras. Aparecen al volver a la app.

## Desarrollo

Necesita Node.js.

```
npm install
npm start        # abre la app
npm test         # ejecuta las pruebas (abre la ventana unos segundos, sin sonido)
npm run dist     # crea el instalador en dist/
```

## Estructura

- `src/main.js`: ventana, diálogos y escritura de archivos.
- `src/speech.js` y `src/speech-worker.ps1`: generan la voz con Windows.
- `src/migrate.js`: recupera los datos de cuando la app se llamaba «Texto a voz».
- `src/synth/`: voz sintética. Pasa el texto a sonidos y los genera con un sintetizador de formantes.
- `src/renderer/`: interfaz, efectos y codificación de audio.
- `src/renderer/i18n.js`: textos en español e inglés.
- `web/index.html`: versión de navegador. En Edge ofrece además las voces «Online (Natural)», que necesitan internet y envían el texto a Microsoft.

La codificación MP3 usa [lamejs](https://github.com/shijinyu/lamejs) (LGPL-3.0). La pronunciación inglesa usa el [diccionario CMU](https://github.com/words/cmu-pronouncing-dictionary).

## Licencia

Cualquiera puede usar, copiar, modificar y compartir este proyecto, también con fines comerciales, siempre que conserve el aviso de autoría. Consulta la [licencia MIT](LICENSE) (en inglés). Los componentes de terceros conservan sus propias licencias.
