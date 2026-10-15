/*
 * A soft paper sound for turning pages (off unless you switch it on in Aa).
 * Made on the phone from a short burst of filtered noise, so there's no
 * sound file to download.
 */

let ctx: AudioContext | null = null;

export function playPageTurn() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") ctx.resume();
    const now = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * 0.32);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // A rustle that swells and fades, with a little flutter, like paper.
      const env = Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t) * (0.75 + 0.25 * Math.sin(t * 90));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.setValueAtTime(2600, now);
    band.frequency.linearRampToValueAtTime(1400, now + 0.3);
    band.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    src.connect(band).connect(gain).connect(ctx.destination);
    src.start(now);
  } catch {}
}
