/** What Avid's lips follow: the sound that is playing now. The speech code plugs its sound in here; the picture only reads, so either side can be replaced alone. */
let ear: AnalyserNode | null = null, peak = .12, wave = new Uint8Array(512), tones = new Uint8Array(512)
/** put between the sound and the loudspeaker */
export function listenTo(ctx: AudioContext, sound: AudioNode): void {
  ear = ctx.createAnalyser(); ear.fftSize = 1024; ear.smoothingTimeConstant = .35; peak = .12
  wave = new Uint8Array(ear.frequencyBinCount); tones = new Uint8Array(ear.frequencyBinCount); sound.connect(ear)
}
export function stopListening(): void { ear?.disconnect(); ear = null }
/** open 0..1, wide -1 (round) .. 1 (spread); null when nothing plays */
export function lips(): { open: number; wide: number } | null {
  if (!ear) return null
  ear.getByteTimeDomainData(wave); let e = 0
  for (const v of wave) e += ((v - 128) / 128) ** 2
  e = Math.sqrt(e / wave.length); peak = Math.max(.05, peak * .997, e)
  const open = Math.min(1, Math.pow(Math.max(0, e - .012) / peak, .8) * 1.1)
  ear.getByteFrequencyData(tones); const hz = ear.context.sampleRate / ear.fftSize; let low = 0, high = 0
  tones.forEach((v, i) => { const f = i * hz; if (f > 250 && f < 900) low += v; else if (f > 1700 && f < 3200) high += v })
  return { open, wide: Math.max(-1, Math.min(1, (high * .5 - low * .55) / (high + low + 1) * 2.2)) * open }
}
