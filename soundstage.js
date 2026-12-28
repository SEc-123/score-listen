// Delays and decay are in seconds. The direct path keeps the original stereo image.
export const scenes = [
  { id: 'off', label: '原声', description: '保留原来的声场，均衡器仍可单独使用。' },
  { id: 'surround', label: '3D 环绕', description: '耳机试听，左右声源展开，保留中央人声。',
    delay: 0.012, decay: 0.55, cutoff: 9000, level: 0.31, spatial: true },
  { id: 'live', label: '演出现场', description: '舞台靠前，两侧有清晰的反射声。',
    delay: 0.026, decay: 1.22, cutoff: 7800, level: 0.53 },
  { id: 'orbit', label: '环绕旋转', description: '戴上耳机，听声源缓慢绕身移动。',
    delay: 0.019, decay: 0.42, cutoff: 8000, level: 0.19, spatial: true },
  { id: 'studio', label: '录音棚', description: '短促、收敛的反射声，适合听人声细节。',
    delay: 0.006, decay: 0.24, cutoff: 10500, level: 0.32 },
  { id: 'club', label: '小酒馆', description: '近距离的暖声，适合吉他和小编制乐队。',
    delay: 0.014, decay: 0.68, cutoff: 4900, level: 0.47 },
  { id: 'hall', label: '音乐厅', description: '自然延展的尾音，适合钢琴和弦乐。',
    delay: 0.034, decay: 1.85, cutoff: 7100, level: 0.57 },
  { id: 'cinema', label: '沉浸影院', description: '柔和的侧墙反射，拉开前后层次。',
    delay: 0.021, decay: 0.96, cutoff: 5800, level: 0.5 },
  { id: 'arena', label: '体育场', description: '远处的看台回声，适合鼓点和大合唱。',
    delay: 0.076, decay: 2.15, cutoff: 5500, level: 0.61 },
  { id: 'chapel', label: '大教堂', description: '悠长、绵密的混响，适合空灵人声。',
    delay: 0.048, decay: 3.1, cutoff: 6300, level: 0.72 },
  { id: 'valley', label: '山谷回声', description: '间隔分明的远处回声，逐次衰减。',
    delay: 0.21, decay: 1.58, cutoff: 4100, level: 0.6 }
];

// Build a stereo room response locally. Different wall arrival times keep even
// a mono source spacious. Scale the diffuse field independently of sample rate.
function roomImpulse(context, scene) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, Math.ceil((scene.delay + scene.decay) * rate), rate);
  const echo = scene.id === 'valley';
  let seed = Math.round(scene.decay * 10000);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    const start = Math.round((scene.delay + channel * 0.0023) * rate);
    const decay = 10 ** (-3 / (rate * scene.decay));
    let level = (echo ? 0.2 : 0.82) * Math.sqrt(3 * (1 - decay * decay));
    for (let i = start; i < data.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648 - 1) * level;
      level *= decay;
    }
    const walls = echo ? [1, 2, 3, 4, 5] : [1, 1.33, 1.76, 2.25, 2.92];
    const strength = echo ? [0.78, 0.44, 0.27, 0.17, 0.08] : [0.39, -0.32, 0.25, 0.2, -0.16];
    walls.forEach((time, i) => {
      const offset = (i + channel) % 2 ? 0.0037 : 0;
      data[Math.round((scene.delay * time + offset) * rate)] += strength[i];
    });
  }
  return buffer;
}

function addSpatialSources(context, input, output, orbit) {
  const panner = (x, z) => {
    const node = context.createPanner();
    node.panningModel = 'HRTF';
    node.rolloffFactor = 0;
    node.positionX.value = x;
    node.positionY.value = 0.16;
    node.positionZ.value = z;
    node.connect(output);
    return node;
  };
  if (!orbit) {
    // Upmix mono before splitting so both virtual speakers receive a signal.
    const stereo = context.createGain();
    stereo.channelCountMode = 'explicit';
    stereo.channelCount = 2;
    stereo.gain.value = 0.48;
    const split = context.createChannelSplitter(2);
    input.connect(stereo).connect(split);
    split.connect(panner(-0.93, -0.38), 0);
    split.connect(panner(0.93, -0.38), 1);
    return [];
  }
  const moving = panner(0, 0);
  input.connect(moving);
  // Quadrature oscillators keep movement on the audio clock, even off screen.
  const x = context.createOscillator();
  const z = context.createOscillator();
  z.setPeriodicWave(context.createPeriodicWave([0, -1], [0, 0]));
  x.frequency.value = z.frequency.value = 1 / 14;
  x.connect(moving.positionX);
  z.connect(moving.positionZ);
  const now = context.currentTime;
  x.start(now);
  z.start(now);
  return [x, z];
}

function createRoom(context, input, output, scene) {
  const feed = context.createBiquadFilter();
  feed.type = 'highpass';
  feed.frequency.value = 120;
  const damping = context.createBiquadFilter();
  damping.frequency.value = Math.min(context.sampleRate * 0.45, scene.cutoff);
  const reverb = context.createConvolver();
  reverb.normalize = false;
  reverb.buffer = roomImpulse(context, scene);
  const reflections = context.createGain();
  reflections.gain.value = scene.level;
  const mix = context.createGain();
  mix.gain.value = 0;
  feed.connect(damping).connect(reverb).connect(reflections).connect(mix);
  const motion = scene.spatial
    ? addSpatialSources(context, feed, mix, scene.id === 'orbit') : [];
  input.connect(feed);
  mix.connect(output);
  return {
    id: scene.id,
    gain: mix.gain,
    dispose() {
      for (const oscillator of motion) oscillator.stop();
      input.disconnect(feed);
      mix.disconnect();
      reverb.disconnect();
    }
  };
}

export class SoundStage {
  constructor(context, input, destination) {
    this.context = context;
    this.input = input;
    this.dry = context.createGain();
    this.output = context.createGain();
    input.connect(this.dry).connect(this.output).connect(destination);
  }

  set(id, amount) {
    const scene = scenes.find((item) => item.id === id);
    const depth = scene && id !== 'off' ? Math.max(0, Math.min(100, amount)) / 100 : 0;
    const now = this.context.currentTime;
    if (this.room && this.room.id !== id) {
      const previous = this.room;
      previous.gain.setTargetAtTime(0, now, 0.015);
      setTimeout(() => previous.dispose(), 120);
      this.room = null;
    }
    if (depth && !this.room) this.room = createRoom(this.context, this.input, this.output, scene);
    this.dry.gain.setTargetAtTime(1 - depth * (scene?.spatial ? 0.59 : 0.23), now, 0.015);
    this.room?.gain.setTargetAtTime(depth * (scene.spatial ? 0.72 : 1), now, 0.015);
  }
}
