import { useEffect, useRef, useState } from 'react'
import { ChunkedRecorder } from '../lib/recorder'
import { saveMeeting } from '../lib/db'
import { loadSettings, hasKeys } from '../lib/settings'
import { processMeeting } from '../lib/pipeline'
import { formatTime } from '../lib/summarize'
import type { Meeting } from '../lib/types'
import { defaultTitle, go, newId } from './common'


type Phase = 'starting' | 'recording' | 'saving' | 'error'

export function RecordView({ onSaved }: { onSaved: (m: Meeting) => void }) {
  const recRef = useRef<ChunkedRecorder | null>(null)
  const startedAt = useRef(new Date())
  const [phase, setPhase] = useState<Phase>('starting')
  const [paused, setPaused] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    const rec = new ChunkedRecorder()
    recRef.current = rec
    rec.onLevel = setLevel
    let cancelled = false
    rec
      .start()
      .then(() => {
        if (cancelled) return rec.cancel()
        startedAt.current = new Date()
        setPhase('recording')
      })
      .catch((e: unknown) => {
        setPhase('error')
        const name = (e as { name?: string })?.name
        setError(
          name === 'NotAllowedError'
            ? '마이크 사용이 허용되지 않았어요. 브라우저 주소창의 설정에서 마이크를 허용해 주세요.'
            : '마이크를 켤 수 없어요. 다른 앱이 마이크를 쓰고 있는지 확인해 주세요.',
        )
      })
    const t = window.setInterval(() => setElapsed(rec.elapsed()), 500)
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      cancelled = true
      clearInterval(t)
      window.removeEventListener('beforeunload', warn)
      if (recRef.current === rec) rec.cancel()
    }
  }, [])

  function togglePause() {
    const rec = recRef.current
    if (!rec) return
    if (rec.paused) rec.resume()
    else rec.pause()
    setPaused(rec.paused)
  }

  async function stop() {
    const rec = recRef.current
    if (!rec) return
    setPhase('saving')
    const res = await rec.stop()
    recRef.current = null
    if (res.chunks.length === 0) {
      setPhase('error')
      setError('녹음된 소리가 없어요.')
      return
    }
    const m: Meeting = {
      id: newId(),
      title: defaultTitle(startedAt.current),
      createdAt: startedAt.current.getTime(),
      durationSec: res.durationSec,
      mimeType: res.mimeType,
      chunks: res.chunks,
      chunkDurations: res.chunkDurations,
      status: 'recorded',
      speakerNames: {},
    }
    await saveMeeting(m)
    onSaved(m)
    if (hasKeys(loadSettings())) void processMeeting(m.id, onSaved)
    go('meeting/' + m.id)
  }

  function cancel() {
    if (phase === 'recording' && !confirm('녹음을 저장하지 않고 나갈까요?')) return
    recRef.current?.cancel()
    recRef.current = null
    go('')
  }

  return (
    <div className="record-view">
      <header className="topbar">
        <button className="link-btn" onClick={cancel}>
          취소
        </button>
      </header>

      {phase === 'error' ? (
        <div className="notice notice-error">{error}</div>
      ) : (
        <>
          <div className={`rec-indicator ${paused ? 'paused' : ''}`}>
            <span className="dot" />
            {phase === 'starting' ? '마이크 준비 중' : paused ? '일시정지' : '녹음 중'}
          </div>
          <div className="timer">{formatTime(elapsed)}</div>
          <div className="meter">
            <div className="meter-fill" style={{ width: `${paused ? 0 : level * 100}%` }} />
          </div>
          <p className="hint">
            녹음하는 동안 이 화면을 켜 둔 채로 두세요. 다른 앱으로 가거나 화면이 꺼지면 녹음이 멈출 수 있어요.
          </p>
          <div className="rec-controls">
            <button className="btn secondary" onClick={togglePause} disabled={phase !== 'recording'}>
              {paused ? '다시 녹음' : '일시정지'}
            </button>
            <button className="btn stop" onClick={stop} disabled={phase !== 'recording'}>
              {phase === 'saving' ? '저장 중…' : '끝내고 정리하기'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
