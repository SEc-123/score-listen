// A ring of 48 spectrum bands, with four interpolated spokes per band.
const colors = [
  '#ff9055', '#ff626f', '#ff479d', '#ef58ef', '#bc70ff', '#865fff',
  '#6885ff', '#4ba9ff', '#46d7ff', '#46f7e1', '#69fca8', '#ffdc76'
];
const spokes = 192;
const turn = Math.PI * 2;

// Reuse a soft light texture instead of blurring the whole canvas every frame.
function bloomAtlas() {
  const atlas = document.createElement('canvas');
  atlas.width = 64 * colors.length;
  atlas.height = 64;
  const ctx = atlas.getContext('2d');
  colors.forEach((color, i) => {
    const glow = ctx.createRadialGradient(i * 64 + 32, 32, 0, i * 64 + 32, 32, 32);
    glow.addColorStop(0, color + 'aa');
    glow.addColorStop(0.35, color + '40');
    glow.addColorStop(1, color + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(i * 64, 0, 64, 64);
  });
  return atlas;
}

export class ParticleVisualizer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.glow = bloomAtlas();
    this.levels = new Float32Array(48);
    this.ring = Array.from({ length: spokes }, (_, i) => {
      const angle = turn * i / spokes;
      return {
        angle, x: Math.cos(angle), y: Math.sin(angle),
        color: Math.floor(colors.length * i / spokes),
        phase: Math.random() * turn,
        drift: Math.random()
      };
    });
    this.clear();
  }

  clear() {
    this.levels.fill(0);
    this.phase = 0;
    this.lastTime = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  resize() {
    const { canvas } = this;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return false;
    if (width !== this.width || height !== this.height || ratio !== this.ratio) {
      this.width = width;
      this.height = height;
      this.ratio = ratio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const fade = this.ctx.createLinearGradient(0, 0, 0, height);
      fade.addColorStop(0, 'transparent');
      fade.addColorStop(0.08, '#000');
      fade.addColorStop(0.92, '#000');
      fade.addColorStop(1, 'transparent');
      this.fade = fade;
    }
    return true;
  }

  draw(spectrum, timeMs = performance.now()) {
    if (!this.resize()) return;
    const dt = this.lastTime == null ? 1 / 30 : Math.min(0.06, Math.max(0, (timeMs - this.lastTime) / 1000));
    this.lastTime = timeMs;
    const levels = this.levels;
    const attack = 1 - Math.exp(-dt * 32), release = 1 - Math.exp(-dt * 7);
    let bass = 0, mids = 0, highs = 0;
    for (let i = 0; i < levels.length; i++) {
      const delta = (spectrum?.[i] || 0) - levels[i];
      levels[i] += delta * (delta > 0 ? attack : release);
      if (i < 13) bass += levels[i] / 13;
      else if (i < 33) mids += levels[i] / 20;
      else highs += levels[i] / 15;
    }
    const energy = bass * 0.37 + mids * 0.43 + highs * 0.2;
    this.phase += dt * energy * 2.4;
    const t = this.phase;
    const { ctx, width, height } = this;
    const size = Math.min(width * 0.64, height);
    const radius = size * (0.288 + bass * 0.044);
    const stretch = Math.min(1.45, width / size * 0.84);
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < spokes; i++) {
      const point = this.ring[i], a = point.angle;
      const band = Math.floor(i / 4);
      const level = levels[band] + (levels[(band + 1) % levels.length] - levels[band]) * (i % 4) / 4;
      const wave = Math.sin(3 * a - t) + 0.5 * Math.cos(5 * a + 1.5 * t);
      const r = radius + size * (0.025 * wave + 0.05 * (level - energy));
      const x = point.x * stretch;
      const y = point.y + point.x * Math.sin(t * 0.36) * 0.12;
      const centerX = width / 2 + x * r, centerY = height / 2 + y * r;
      if (i % 4 === 0) {
        const diameter = size * 0.53;
        ctx.globalAlpha = 0.08 + 0.22 * level;
        ctx.drawImage(this.glow, point.color * 64, 0, 64, 64,
          centerX - diameter / 2, centerY - diameter / 2, diameter, diameter);
      }
      ctx.fillStyle = colors[point.color];
      const amplitude = size * (0.032 + 0.046 * mids + 0.032 * level);
      for (let j = 0; j < 14; j++) {
        const v = j / 13 - 0.5;
        const curl = Math.sin(4 * a + v * 5 + t * 1.25);
        const offset = amplitude * (v + 0.64 * curl);
        const drift = Math.cos(2 * a - t + v * 3) * amplitude * v;
        const dot = 0.65 + (0.72 + 0.65 * level) * (0.5 + 0.5 * curl);
        ctx.globalAlpha = (0.55 - 0.5 * Math.abs(v)) * (0.46 + level);
        ctx.fillRect(centerX + x * offset - y * drift, centerY + y * offset + x * drift, dot, dot);
      }
      // Individual overtones throw sparks away from the moving ribbon.
      const life = (point.drift + t * 0.25) % 1;
      const spark = amplitude * (0.55 + life * 2.5) * Math.sin(point.phase);
      const dot = 0.75 + 1.45 * highs + point.drift * 0.45;
      ctx.globalAlpha = Math.sin(life * Math.PI) * (0.24 + level * 0.75);
      ctx.fillRect(centerX + x * spark, centerY + y * spark, dot, dot);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = this.fade;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
  }
}
