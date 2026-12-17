export type AmbienceKind = 'off' | 'rain' | 'ocean' | 'brown';

interface AmbienceNodes {
  kind: Exclude<AmbienceKind, 'off'>;
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  presetGain: GainNode;
  lfo?: OscillatorNode;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let nodes: AmbienceNodes | null = null;
let currentKind: AmbienceKind = 'off';
let currentVolume = 0.5;

function ensureContext(): AudioContext {
  ctx ??= new AudioContext();
  master ??= ctx.createGain();
  master.connect(ctx.destination);
  return ctx;
}

function noiseBuffer(audioCtx: AudioContext, brown: boolean): AudioBuffer {
  const length = audioCtx.sampleRate * 2;
  const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  if (brown) {
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
  } else {
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return buffer;
}

function disconnectNodes(target: AmbienceNodes | null): void {
  if (!target) return;
  try {
    target.source.stop();
  } catch {
    // Already stopped.
  }
  target.lfo?.stop();
  target.source.disconnect();
  target.filter.disconnect();
  target.presetGain.disconnect();
  target.lfo?.disconnect();
}

function buildNodes(audioCtx: AudioContext, kind: AmbienceKind): AmbienceNodes {
  const isBrown = kind === 'brown' || kind === 'ocean';
  const source = audioCtx.createBufferSource();
  source.buffer = noiseBuffer(audioCtx, isBrown);
  source.loop = true;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.4;

  const presetGain = audioCtx.createGain();
  const presetLevel = kind === 'rain' ? 0.5 : kind === 'ocean' ? 0.8 : 0.6;

  let lfo: OscillatorNode | undefined;
  if (kind === 'ocean') {
    filter.frequency.value = 480;
    presetGain.gain.value = presetLevel;
    lfo = audioCtx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.07;
    const depthFreq = audioCtx.createGain();
    depthFreq.gain.value = 180;
    lfo.connect(depthFreq).connect(filter.frequency);
    const depthGain = audioCtx.createGain();
    depthGain.gain.value = presetLevel * 0.35;
    lfo.connect(depthGain).connect(presetGain.gain);
    lfo.start();
  } else {
    filter.frequency.value = kind === 'rain' ? 1100 : 380;
    presetGain.gain.value = presetLevel;
  }

  source.connect(filter).connect(presetGain).connect(master!);
  source.start();
  return { kind: kind as Exclude<AmbienceKind, 'off'>, source, filter, presetGain, lfo };
}

function rampMaster(target: number): void {
  if (!ctx || !master) return;
  const now = ctx.currentTime;
  master.gain.cancelScheduledValues(now);
  master.gain.setTargetAtTime(target, now, 0.2);
}

/** Starts (or adjusts) ambience. Call from a user gesture (Start/Resume). */
export function startAmbience(kind: AmbienceKind, volume = currentVolume): void {
  try {
    currentVolume = volume;
    if (kind === 'off') {
      pauseAmbience();
      return;
    }
    const audioCtx = ensureContext();
    void audioCtx.resume();
    if (nodes && currentKind === kind) {
      rampMaster(volume * 0.6);
      return;
    }
    disconnectNodes(nodes);
    nodes = buildNodes(audioCtx, kind);
    currentKind = kind;
    master!.gain.value = 0;
    rampMaster(volume * 0.6);
  } catch {
    // Audio unavailable (e.g. no gesture yet): timer keeps working silently.
  }
}

/** Fades ambience out but keeps the graph for a quick resume. */
export function pauseAmbience(): void {
  rampMaster(0);
}

/** Tears down all ambience nodes (session end / unmount). */
export function stopAmbience(): void {
  rampMaster(0);
  const old = nodes;
  nodes = null;
  currentKind = 'off';
  if (old) {
    window.setTimeout(() => disconnectNodes(old), 500);
  }
}
