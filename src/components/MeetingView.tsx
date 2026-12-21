import { useEffect, useMemo, useRef, useState } from 'react'
import type { Meeting, Settings } from '../lib/types'
import { deleteMeeting, updateMeeting } from '../lib/db'
import { hasKeys } from '../lib/settings'
import { isProcessing, processMeeting } from '../lib/pipeline'
import { formatTime, speakerLabel } from '../lib/summarize'
import { BackButton, StatusBadge, formatDate, formatDuration, go } from './common'

export function MeetingView({
  meeting: m,
  settings,
  onChange,
  onDeleted,
}: {
  meeting: Meeting | undefined
  settings: Settings
  onChange: (m: Meeting) => void
  onDeleted: () => void
}) {
  const [tab, setTab] = useState<'notes' | 'transcript'>('notes')
  const [copied, setCopied] = useState(false)
  const player = useRef<PlayerHandle>({ seek: () => {} })

  if (!m) {
    return (
      <>
        <header className="topbar">
          <BackButton />
        </header>
        <p className="empty">회의를 찾을 수 없어요.</p>
      </>
    )
  }
  const meeting = m
  const working = meeting.status === 'transcribing' || meeting.status === 'summarizing'
  const keysOk = hasKeys(settings)

  async function rename() {
    const t = prompt('회의 제목', meeting.title)
    if (t && t.trim()) {
      const next = await updateMeeting(meeting.id, { title: t.trim() })
      if (next) onChange(next)
    }
  }

  async function renameSpeaker(id: string) {
    const cur = speakerLabel(id, meeting.speakerNames)
    const name = prompt(`'${cur}'의 이름을 입력하세요 (이 회의 전체에 적용돼요)`, meeting.speakerNames[id] ?? '')
    if (name === null) return
    const speakerNames = { ...meeting.speakerNames }
    if (name.trim()) speakerNames[id] = name.trim()
    else delete speakerNames[id]
    const next = await updateMeeting(meeting.id, { speakerNames })
    if (next) onChange(next)
  }

  async function remove() {
    if (!confirm('이 회의를 삭제할까요? 녹음과 회의록이 모두 지워지고 되돌릴 수 없어요.')) return
    await deleteMeeting(meeting.id)
    onDeleted()
    go('')
  }

  function retry() {
    void processMeeting(meeting.id, onChange)
  }

  async function resummarize() {
    // 화자 이름을 바꾼 뒤 정리를 다시 받을 때 (받아쓰기는 그대로 둔다)
    const next = await updateMeeting(meeting.id, { notes: undefined, status: 'recorded' })
    if (next) onChange(next)
    void processMeeting(meeting.id, onChange)
  }

  async function copyAll() {
    await navigator.clipboard.writeText(meetingToText(meeting))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <header className="topbar">
        <BackButton />
        <div className="top-actions">
          {meeting.notes && (
            <button className="link-btn" onClick={copyAll}>
              {copied ? '복사됨' : '전체 복사'}
            </button>
          )}
          <button className="link-btn danger" onClick={remove}>
            삭제
          </button>
        </div>
      </header>

      <h1 className="meeting-title" onClick={rename} title="눌러서 제목 바꾸기">
        {meeting.title}
      </h1>
      <div className="meta">
        {formatDate(meeting.createdAt)} · {formatDuration(meeting.durationSec)} <StatusBadge m={meeting} />
      </div>

      <Player meeting={meeting} handleRef={player} />

      {working && (
        <div className="notice working">
          <span className="spinner" /> {meeting.progress ?? '정리하는 중'}… 회의 길이에 따라 몇 분 걸려요. 이 화면을 닫지 말아 주세요.
        </div>
      )}
      {meeting.status === 'recorded' && !isProcessing(meeting.id) && (
        <div className="notice">
          {keysOk ? (
            <>
              아직 정리하지 않은 녹음이에요.{' '}
              <button className="btn small" onClick={retry}>
                지금 정리하기
              </button>
            </>
          ) : (
            <>
              정리하려면 <a href="#/settings">설정에서 API 키</a>를 넣은 뒤 다시 와 주세요.
            </>
          )}
        </div>
      )}
      {meeting.status === 'error' && (
        <div className="notice notice-error">
          {meeting.error}{' '}
          <button className="btn small" onClick={retry} disabled={!keysOk}>
            다시 시도
          </button>
        </div>
      )}

      {(meeting.notes || meeting.transcript) && (
        <div className="tabs">
          <button className={tab === 'notes' ? 'on' : ''} onClick={() => setTab('notes')}>
            회의록
          </button>
          <button className={tab === 'transcript' ? 'on' : ''} onClick={() => setTab('transcript')}>
            전체 받아쓰기
          </button>
        </div>
      )}

      {tab === 'notes' && meeting.notes && (
        <div className="notes">
          <section>
            <h3>핵심 요약</h3>
            <ul>
              {meeting.notes.summary.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </section>
          <section>
            <h3>결정 사항</h3>
            {meeting.notes.decisions.length ? (
              <ul>
                {meeting.notes.decisions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">확정된 결정 사항이 없어요.</p>
            )}
          </section>
          <section>
            <h3>할 일</h3>
            {meeting.notes.actionItems.length ? (
              <ul className="todo">
                {meeting.notes.actionItems.map((a, i) => (
                  <li key={i}>
                    <span>{a.task}</span>
                    {(a.owner || a.due) && (
                      <span className="todo-meta">
                        {a.owner && <span>👤 {a.owner}</span>}
                        {a.due && <span>📅 {a.due}</span>}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">정해진 할 일이 없어요.</p>
            )}
          </section>
        </div>
      )}

      {tab === 'transcript' && meeting.transcript && (
        <Transcript
          meeting={meeting}
          onSpeaker={renameSpeaker}
          onSeek={(c, t) => player.current.seek(c, t)}
          onResummarize={resummarize}
          canResummarize={keysOk && !working}
        />
      )}
    </>
  )
}

function Transcript({
  meeting,
  onSpeaker,
  onSeek,
  onResummarize,
  canResummarize,
}: {
  meeting: Meeting
  onSpeaker: (id: string) => void
  onSeek: (chunk: number, t: number) => void
  onResummarize: () => void
  canResummarize: boolean
}) {
  const speakers = useMemo(
    () => [...new Set(meeting.transcript!.map((s) => s.speaker))].sort(),
    [meeting.transcript],
  )
  return (
    <div className="transcript">
      <div className="speaker-bar">
        <span className="muted">이름을 눌러 바꿀 수 있어요:</span>
        {speakers.map((id) => (
          <button key={id} className={`chip sp-${speakerColor(id)}`} onClick={() => onSpeaker(id)}>
            {speakerLabel(id, meeting.speakerNames)}
          </button>
        ))}
        {Object.keys(meeting.speakerNames).length > 0 && (
          <button className="btn small secondary" onClick={onResummarize} disabled={!canResummarize}>
            바뀐 이름으로 다시 정리
          </button>
        )}
      </div>
      {meeting.diarized === false && (
        <p className="muted small">
          이 회의는 소리 대신 글의 흐름으로 말한 사람을 나눴어요. 틀린 곳이 있을 수 있어요.
        </p>
      )}
      {meeting.transcript!.map((s, i) => (
        <div key={i} className="line">
          <button className="time" onClick={() => onSeek(s.chunk, s.chunkStart)}>
            {formatTime(s.start)}
          </button>
          <div>
            <button className={`speaker sp-${speakerColor(s.speaker)}`} onClick={() => onSpeaker(s.speaker)}>
              {speakerLabel(s.speaker, meeting.speakerNames)}
            </button>
            <p>{s.text}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

function speakerColor(id: string) {
  const n = Number(/\d+/.exec(id)?.[0] ?? 0)
  return n % 6
}

interface PlayerHandle {
  seek: (chunk: number, t: number) => void
}

/** 여러 조각으로 나뉜 녹음을 이어서 재생한다. */
function Player({ meeting, handleRef }: { meeting: Meeting; handleRef: React.RefObject<PlayerHandle> }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [idx, setIdx] = useState(0)
  const pendingSeek = useRef<number | null>(null)
  const autoplay = useRef(false)
  const urls = useMemo(() => meeting.chunks.map((b) => URL.createObjectURL(b)), [meeting.chunks])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])

  useEffect(() => {
    handleRef.current = {
      seek: (chunk, t) => {
        autoplay.current = true
        if (chunk === idx && audio.current) {
          audio.current.currentTime = t
          void audio.current.play()
        } else {
          pendingSeek.current = t
          setIdx(chunk)
        }
      },
    }
  }, [handleRef, idx])

  if (!urls.length) return null
  return (
    <div className="player">
      <audio
        ref={audio}
        src={urls[idx]}
        controls
        preload="metadata"
        onLoadedMetadata={() => {
          if (pendingSeek.current !== null && audio.current) {
            audio.current.currentTime = pendingSeek.current
            pendingSeek.current = null
          }
          if (autoplay.current) void audio.current?.play()
        }}
        onPlay={() => (autoplay.current = true)}
        onPause={(e) => {
          if (!e.currentTarget.ended) autoplay.current = false
        }}
        onEnded={() => {
          if (idx < urls.length - 1) {
            autoplay.current = true
            setIdx(idx + 1)
          }
        }}
      />
      {urls.length > 1 && (
        <div className="muted small">
          {idx + 1}/{urls.length} 부분 재생 중 (10분씩 나뉘어 저장돼요)
        </div>
      )}
    </div>
  )
}

function meetingToText(m: Meeting): string {
  const n = m.notes!
  const lines = [
    `# ${m.title}`,
    `${formatDate(m.createdAt)} · ${formatDuration(m.durationSec)}`,
    '',
    '## 핵심 요약',
    ...n.summary.map((s) => `- ${s}`),
    '',
    '## 결정 사항',
    ...(n.decisions.length ? n.decisions.map((s) => `- ${s}`) : ['- 없음']),
    '',
    '## 할 일',
    ...(n.actionItems.length
      ? n.actionItems.map(
          (a) => `- ${a.task}${a.owner ? ` (담당: ${a.owner})` : ''}${a.due ? ` (기한: ${a.due})` : ''}`,
        )
      : ['- 없음']),
  ]
  if (m.transcript) {
    lines.push('', '## 전체 받아쓰기')
    for (const s of m.transcript) {
      lines.push(`[${formatTime(s.start)}] ${speakerLabel(s.speaker, m.speakerNames)}: ${s.text}`)
    }
  }
  return lines.join('\n')
}
