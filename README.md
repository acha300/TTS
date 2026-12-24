# TTS

[Español](README.es.md)

A Windows 10 and 11 desktop app that reads text aloud and saves it as MP3 or WAV. It uses the voices installed in Windows or a fully synthetic voice you can edit. The app works offline and never sends your text anywhere.

## Install

1. Download `Instalar-TTS-<version>.exe` from the [latest release](https://github.com/acha300/TTS/releases/latest).
2. Run it and follow the steps. It installs for your user only, so it doesn't need administrator rights.
3. Open **TTS** from the desktop or the Start menu.

The installer isn't code-signed, so Windows SmartScreen may warn you about an unknown publisher. If you downloaded it from this repository, choose **More info** and then **Run anyway**.

To switch the interface to English, open **Configuración** at the bottom left and set **Idioma** to **English**. The theme is in the same place.

## Update

The app doesn't update itself.

1. Close TTS.
2. Download the installer from the [latest release](https://github.com/acha300/TTS/releases/latest).
3. Run it. It replaces the installed version, so you don't need to uninstall first.

Your text, settings and voice profiles are kept. They are stored in `%APPDATA%\TTS`, separate from the program.

## Uninstall

Open Windows **Settings > Apps**, find **TTS** and choose **Uninstall**. Your data stays in `%APPDATA%\TTS`; delete that folder too if you don't want to keep it.

## Features

- **Speech:** voice, speed, pitch, timbre and pause between sentences.
- **Sound:** volume, bass, treble, reverb, echo, robot effect and telephone sound.
- **Synthetic voice:** generated from scratch, in Spanish and English. You can edit its base pitch, intonation, waveform and more, as well as the sound, length and pitch of each letter.
- **Profiles:** ten built in, plus the ones you save.
- **Interface:** Spanish or English, with a light, dark or match-Windows theme.

To get more voices, open the **Voice** tab, choose **Add Windows voices** and install the ones you want. They appear when you return to the app.

## Run from source

You need [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22.12 or later.

```
git clone https://github.com/acha300/TTS.git
cd TTS
npm install
npm start
```

To update your copy:

```
git pull
npm install
```

Other commands:

```
npm test         # runs the tests (opens the window for a few seconds, muted)
npm run dist     # builds the installer in dist/
```

If `npm run dist` fails, try again from a folder with a short path: the installer tool can't handle very long paths.

## Project structure

- `src/main.js`: window, dialogs and file writing.
- `src/speech.js` and `src/speech-worker.ps1`: speech from Windows voices.
- `src/synth/`: synthetic voice. Turns text into sounds and generates them with a formant synthesizer.
- `src/renderer/`: interface, effects and audio encoding.
- `src/renderer/i18n.js`: Spanish and English texts.
- `src/migrate.js`: recovers data from when the app was called "Texto a voz".
- `web/index.html`: browser version. In Edge it also offers the "Online (Natural)" voices, which need internet and send the text to Microsoft.

## Credits

MP3 encoding uses [lamejs](https://github.com/shijinyu/lamejs) (LGPL-3.0). English pronunciation uses the [CMU dictionary](https://github.com/words/cmu-pronouncing-dictionary).

## License

Anyone can use, copy, modify and share this project, including commercially, as long as the copyright notice is kept. See the [MIT License](LICENSE). Third-party components keep their own licenses.
