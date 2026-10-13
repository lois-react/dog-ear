/*
 * Ambient sounds for reading sessions, made on the phone with the Web Audio
 * API (no downloads): soft rain, or a fireplace with crackles. Ported from
 * the prototype's setSound().
 */
export type Sound = "rain" | "fire" | "off";

let ctx: AudioContext | null = null;
let nodes: AudioNode[] = [];
let crackle: ReturnType<typeof setInterval> | undefined;

function noise(c: AudioContext, brown: boolean) {
  const n = c.sampleRate * 3;
  const b = c.createBuffer(1, n, c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return b;
}

export function setSound(kind: Sound) {
  for (const n of nodes) {
    try {
      (n as AudioScheduledSourceNode).stop?.();
    } catch {}
    try {
      n.disconnect();
    } catch {}
  }
  nodes = [];
  clearInterval(crackle);
  if (kind === "off") return;

  ctx ??= new AudioContext();
  const c = ctx;
  c.resume().catch(() => {});
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(c.destination);
  out.gain.linearRampToValueAtTime(1, c.currentTime + 1.5);
  const src = c.createBufferSource();
  src.buffer = noise(c, kind === "fire");
  src.loop = true;

  if (kind === "rain") {
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1400;
    bp.Q.value = 0.6;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 5000;
    const g = c.createGain();
    g.gain.value = 0.16;
    src.connect(bp).connect(lp).connect(g).connect(out);
    nodes.push(bp, lp, g);
  } else {
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 500;
    const g = c.createGain();
    g.gain.value = 0.5;
    src.connect(lp).connect(g).connect(out);
    nodes.push(lp, g);
    crackle = setInterval(() => {
      if (Math.random() >= 0.55) return;
      const o = c.createBufferSource();
      const cb = c.createBuffer(1, c.sampleRate * 0.03, c.sampleRate);
      const cd = cb.getChannelData(0);
      for (let i = 0; i < cd.length; i++) cd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / cd.length, 4);
      o.buffer = cb;
      const hp = c.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1500 + Math.random() * 2500;
      const cg = c.createGain();
      cg.gain.value = 0.08 + Math.random() * 0.25;
      o.connect(hp).connect(cg).connect(out);
      o.start(c.currentTime);
    }, 140);
  }
  src.start();
  nodes.push(src, out);
}
