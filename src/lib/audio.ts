/** 녹음 조각에서 특정 구간을 잘라 16kHz 모노 WAV data URL로 만든다 (화자 견본용). */
const SAMPLE_RATE = 16000

export async function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE)
  const data = await blob.arrayBuffer()
  return ctx.decodeAudioData(data)
}

export function clipToWavDataUrl(buf: AudioBuffer, start: number, end: number): string {
  const sr = buf.sampleRate
  const from = Math.max(0, Math.floor(start * sr))
  const to = Math.min(buf.length, Math.floor(end * sr))
  const len = Math.max(0, to - from)
  // 여러 채널이면 평균해 모노로
  const mono = new Float32Array(len)
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c)
    for (let i = 0; i < len; i++) mono[i] += ch[from + i] / buf.numberOfChannels
  }
  return 'data:audio/wav;base64,' + bytesToBase64(encodeWav(mono, sr))
}

function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(bytes)
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  v.setUint32(4, 36 + samples.length * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true) // PCM
  v.setUint16(22, 1, true) // mono
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  writeStr(36, 'data')
  v.setUint32(40, samples.length * 2, true)
  let o = 44
  for (const s of samples) {
    const x = Math.max(-1, Math.min(1, s))
    v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true)
    o += 2
  }
  return new Uint8Array(bytes)
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step))
  }
  return btoa(bin)
}

/** 오디오 파일 길이(초)를 알아낸다. 실패하면 0. */
export async function blobDuration(blob: Blob): Promise<number> {
  try {
    const buf = await decodeBlob(blob)
    return buf.duration
  } catch {
    return 0
  }
}
