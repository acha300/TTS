// Onda de la barra inferior: muestra el nivel real de lo que está sonando.
const meter = { analyser: null, frame: 0, last: 0, levels: [] };
const BAR = 5; // ancho de cada barra con su hueco

function drawMeter() {
  const canvas = $('meter');
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width) return;
  const ratio = devicePixelRatio;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const style = getComputedStyle(canvas);
  const g = canvas.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, width, height);
  const count = Math.floor(width / BAR);
  meter.levels = meter.levels.slice(-count);
  for (let i = 0; i < count; i++) {
    const level = meter.levels[meter.levels.length - count + i] || 0;
    const size = Math.max(3, Math.min(1, level * 2.6) * height);
    g.fillStyle = level > 0.004 ? style.color : style.borderColor;
    g.fillRect(i * BAR, (height - size) / 2, BAR - 2, size);
  }
}

function runMeter(time) {
  if (!meter.analyser) return;
  meter.frame = requestAnimationFrame(runMeter);
  if (time - meter.last < 40 || meter.analyser.context.state !== 'running') return;
  meter.last = time;
  const data = new Float32Array(meter.analyser.fftSize);
  meter.analyser.getFloatTimeDomainData(data);
  let sum = 0;
  for (const x of data) sum += x * x;
  meter.levels.push(Math.sqrt(sum / data.length));
  drawMeter();
}

function startMeter(context, output) {
  stopMeter();
  meter.analyser = context.createAnalyser();
  meter.analyser.fftSize = 1024;
  output.connect(meter.analyser);
  meter.frame = requestAnimationFrame(runMeter);
}

function stopMeter() {
  cancelAnimationFrame(meter.frame);
  meter.analyser = null;
  meter.levels = [];
  drawMeter();
}

new ResizeObserver(drawMeter).observe($('meter'));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawMeter);
