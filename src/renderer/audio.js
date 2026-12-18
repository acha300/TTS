// Efectos de voz y codificación. La misma cadena sirve para escuchar y para exportar.

function impulse(ctx, seconds) {
  const length = Math.round(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  return buffer;
}

function createVoiceChain(ctx, settings) {
  const gain = value => { const g = ctx.createGain(); g.gain.value = value; return g; };
  const filter = (type, frequency) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    return f;
  };
  const input = gain(1);

  // Robot: modulación en anillo mezclada con la voz original
  const robotDry = gain(1), robotWet = gain(0), ring = gain(0);
  const oscillator = ctx.createOscillator();
  oscillator.frequency.value = 55;
  oscillator.connect(ring.gain);
  oscillator.start();
  input.connect(robotDry);
  input.connect(ring).connect(robotWet);

  const bass = filter('lowshelf', 220), treble = filter('highshelf', 2800);
  robotDry.connect(bass);
  robotWet.connect(bass);
  const highpass = filter('highpass', 20), lowpass = filter('lowpass', ctx.sampleRate / 2);
  bass.connect(treble).connect(highpass).connect(lowpass);

  const mix = gain(1), volume = gain(1);
  lowpass.connect(mix);

  const delay = ctx.createDelay(1), feedback = gain(0), echoWet = gain(0);
  delay.delayTime.value = 0.28;
  lowpass.connect(delay);
  delay.connect(feedback).connect(delay);
  delay.connect(echoWet).connect(mix);

  const reverb = ctx.createConvolver(), reverbWet = gain(0);
  reverb.buffer = impulse(ctx, 2.2);
  lowpass.connect(reverb).connect(reverbWet).connect(mix);
  mix.connect(volume).connect(ctx.destination);

  function update(s) {
    robotWet.gain.value = s.robot * 1.5;
    robotDry.gain.value = 1 - s.robot;
    bass.gain.value = s.bass;
    treble.gain.value = s.treble;
    highpass.frequency.value = s.phone ? 400 : 20;
    lowpass.frequency.value = s.phone ? 3000 : ctx.sampleRate / 2;
    echoWet.gain.value = s.echo * 0.7;
    feedback.gain.value = s.echo * 0.5;
    reverbWet.gain.value = s.reverb * 1.2;
    // Deja margen para que los realces no saturen
    mix.gain.value = 10 ** (-Math.max(0, s.bass, s.treble) / 40) / (1 + s.reverb * 0.4 + s.echo * 0.3);
    volume.gain.value = s.volume;
  }
  update(settings);
  return { input, output: volume, update };
}

// Quita el silencio final que añade Windows: la pausa la decide el usuario
function trimEnd(ctx, buffer) {
  const data = buffer.getChannelData(0);
  let last = data.length - 1;
  while (last > 0 && Math.abs(data[last]) < 0.003) last--;
  const length = Math.min(data.length, last + Math.round(buffer.sampleRate * 0.06));
  if (length < 1 || length === data.length) return buffer;
  const out = ctx.createBuffer(1, length, buffer.sampleRate);
  out.copyToChannel(data.subarray(0, length), 0);
  return out;
}

async function decodeSpeech(ctx, bytes) {
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return trimEnd(ctx, await ctx.decodeAudioData(copy));
}

function toPcm16(samples) {
  let peak = 1;
  for (const x of samples) if (Math.abs(x) > peak) peak = Math.abs(x);
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = Math.round(samples[i] / peak * 32767);
  return out;
}

function encodeWav(pcm, sampleRate) {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (at, s) => { for (let i = 0; i < 4; i++) bytes[at + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); tag(8, 'WAVE');
  tag(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, pcm.length * 2, true);
  new Int16Array(bytes.buffer, 44).set(pcm);
  return bytes;
}

async function encodeMp3(pcm, sampleRate, cancelled) {
  const encoder = new lamejs.Mp3Encoder(1, sampleRate, 96);
  const parts = [];
  for (let i = 0, n = 0; i < pcm.length; i += 1152, n++) {
    parts.push(new Uint8Array(encoder.encodeBuffer(pcm.subarray(i, i + 1152))));
    if (n % 300 === 299) {
      await new Promise(r => setTimeout(r));
      if (cancelled()) return null;
    }
  }
  parts.push(new Uint8Array(encoder.flush()));
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
