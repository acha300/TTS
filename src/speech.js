const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

// Mantiene un único proceso del motor de voz y le envía peticiones en orden.
class SpeechEngine {
  constructor(script = path.join(__dirname, 'speech-worker.ps1')) {
    this.script = script;
    this.pending = new Map();
    this.nextId = 1;
    this.child = null;
  }

  start() {
    const child = spawn(
      path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.script],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    this.child = child;
    let stderr = '';
    child.stderr.on('data', d => { stderr = (stderr + d).slice(-2000); });
    child.stdin.on('error', () => {});
    readline.createInterface({ input: child.stdout }).on('line', line => {
      let message;
      try { message = JSON.parse(line); } catch { return; }
      const request = this.pending.get(message.id);
      if (!request) return;
      this.pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error));
      else request.resolve(message);
    });
    const failed = reason => {
      if (this.child !== child) return;
      this.child = null;
      for (const { reject } of this.pending.values()) reject(new Error(reason));
      this.pending.clear();
    };
    child.on('error', e => failed(`No se pudo iniciar el motor de voz: ${e.message}`));
    child.on('close', () => failed(`El motor de voz se cerró. ${stderr}`.trim()));
  }

  request(payload) {
    if (!this.child) this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const json = JSON.stringify({ ...payload, id });
      this.child.stdin.write(Buffer.from(json, 'utf8').toString('base64') + '\n');
    });
  }

  async voices() {
    return (await this.request({ type: 'voices' })).voices;
  }

  async synthesize({ text, voice, rate, pitch }) {
    const result = await this.request({ type: 'speak', text, voice, rate, pitch });
    // Windows indica el final de cada palabra de forma inclusiva
    const words = (result.words || []).map(([time, start, end]) => ({ time, start, end: end + 1 }));
    return { audio: Buffer.from(result.audio, 'base64'), words };
  }

  stop() {
    const child = this.child;
    this.child = null;
    for (const { reject } of this.pending.values()) reject(new Error('Motor de voz detenido.'));
    this.pending.clear();
    if (child) { child.stdin.end(); child.kill(); }
  }
}

module.exports = { SpeechEngine };
