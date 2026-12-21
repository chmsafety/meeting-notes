/**
 * 긴 회의를 일정 길이(기본 10분) 조각으로 나눠 녹음한다.
 * OpenAI 받아쓰기는 파일당 25MB·길이 제한이 있어서, 조각마다 독립된
 * 오디오 파일이 되도록 MediaRecorder를 주기적으로 새로 시작한다.
 */
export const CHUNK_SECONDS = Number(import.meta.env.VITE_CHUNK_SECONDS) || 10 * 60

function pickMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ]
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c
  }
  return ''
}

export interface RecordingResult {
  chunks: Blob[]
  chunkDurations: number[]
  mimeType: string
  durationSec: number
}

export class ChunkedRecorder {
  private stream: MediaStream | null = null
  private recorder: MediaRecorder | null = null
  private parts: BlobPart[] = []
  private chunks: Blob[] = []
  private chunkDurations: number[] = []
  private chunkStartedAt = 0
  private elapsedBeforePause = 0
  private segmentStartedAt = 0
  private rotateTimer: number | null = null
  private wakeLock: WakeLockSentinel | null = null
  mimeType = ''
  paused = false
  onLevel?: (level: number) => void
  private audioCtx: AudioContext | null = null
  private levelRaf: number | null = null

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    })
    this.mimeType = pickMimeType()
    this.startMeter()
    await this.acquireWakeLock()
    document.addEventListener('visibilitychange', this.onVisibility)
    this.segmentStartedAt = performance.now()
    this.startChunk()
  }

  /** 회의 시작부터 지금까지 녹음된 시간(초), 일시정지 시간 제외 */
  elapsed(): number {
    if (this.paused) return this.elapsedBeforePause
    return this.elapsedBeforePause + (performance.now() - this.segmentStartedAt) / 1000
  }

  pause() {
    if (!this.recorder || this.paused) return
    this.recorder.pause()
    this.elapsedBeforePause = this.elapsed()
    this.paused = true
    this.clearRotate()
  }

  resume() {
    if (!this.recorder || !this.paused) return
    this.recorder.resume()
    this.paused = false
    this.segmentStartedAt = performance.now()
    this.scheduleRotate()
  }

  async stop(): Promise<RecordingResult> {
    this.clearRotate()
    const total = this.elapsed()
    await this.finishChunk()
    this.cleanup()
    return {
      chunks: this.chunks,
      chunkDurations: this.chunkDurations,
      mimeType: this.mimeType || this.chunks[0]?.type || 'audio/webm',
      durationSec: total,
    }
  }

  cancel() {
    this.clearRotate()
    try {
      this.recorder?.stop()
    } catch {
      // 이미 멈춘 경우
    }
    this.cleanup()
  }

  private startChunk() {
    if (!this.stream) return
    this.parts = []
    const opts: MediaRecorderOptions = { audioBitsPerSecond: 32000 }
    if (this.mimeType) opts.mimeType = this.mimeType
    const rec = new MediaRecorder(this.stream, opts)
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.parts.push(e.data)
    }
    rec.start(5000)
    this.recorder = rec
    this.chunkStartedAt = this.elapsed()
    this.scheduleRotate()
  }

  private finishChunk(): Promise<void> {
    const rec = this.recorder
    if (!rec || rec.state === 'inactive') return Promise.resolve()
    const startedAt = this.chunkStartedAt
    return new Promise((resolve) => {
      rec.onstop = () => {
        const type = rec.mimeType || this.mimeType || 'audio/webm'
        const blob = new Blob(this.parts, { type })
        if (blob.size > 0) {
          this.chunks.push(blob)
          this.chunkDurations.push(Math.max(0, this.elapsed() - startedAt))
        }
        resolve()
      }
      rec.stop()
    })
  }

  private scheduleRotate() {
    this.clearRotate()
    const inChunk = this.elapsed() - this.chunkStartedAt
    const remainingMs = Math.max(1000, (CHUNK_SECONDS - inChunk) * 1000)
    this.rotateTimer = window.setTimeout(async () => {
      await this.finishChunk()
      if (this.stream) this.startChunk()
    }, remainingMs)
  }

  private clearRotate() {
    if (this.rotateTimer !== null) {
      clearTimeout(this.rotateTimer)
      this.rotateTimer = null
    }
  }

  private startMeter() {
    if (!this.stream) return
    try {
      this.audioCtx = new AudioContext()
      const src = this.audioCtx.createMediaStreamSource(this.stream)
      const analyser = this.audioCtx.createAnalyser()
      analyser.fftSize = 512
      src.connect(analyser)
      const buf = new Uint8Array(analyser.fftSize)
      const tick = () => {
        analyser.getByteTimeDomainData(buf)
        let sum = 0
        for (const v of buf) {
          const x = (v - 128) / 128
          sum += x * x
        }
        this.onLevel?.(Math.min(1, Math.sqrt(sum / buf.length) * 4))
        this.levelRaf = requestAnimationFrame(tick)
      }
      tick()
    } catch {
      // 레벨 표시는 없어도 녹음은 된다
    }
  }

  private async acquireWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen')
      }
    } catch {
      // 지원하지 않으면 무시
    }
  }

  private onVisibility = () => {
    if (
      document.visibilityState === 'visible' &&
      this.stream &&
      (!this.wakeLock || this.wakeLock.released)
    ) {
      void this.acquireWakeLock()
    }
  }

  private cleanup() {
    document.removeEventListener('visibilitychange', this.onVisibility)
    if (this.levelRaf !== null) cancelAnimationFrame(this.levelRaf)
    void this.audioCtx?.close().catch(() => {})
    this.audioCtx = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.recorder = null
    void this.wakeLock?.release().catch(() => {})
    this.wakeLock = null
  }
}

export function fileExtension(mime: string): string {
  if (mime.includes('mp4')) return 'm4a'
  if (mime.includes('ogg')) return 'ogg'
  if (mime.includes('wav')) return 'wav'
  if (mime.includes('mpeg')) return 'mp3'
  return 'webm'
}
