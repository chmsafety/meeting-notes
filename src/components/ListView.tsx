import { useRef, useState } from 'react'
import type { Meeting, Settings } from '../lib/types'
import { hasKeys } from '../lib/settings'
import { saveMeeting } from '../lib/db'
import { blobDuration } from '../lib/audio'
import { processMeeting } from '../lib/pipeline'
import { StatusBadge, defaultTitle, formatDate, formatDuration, go, newId } from './common'


const MAX_UPLOAD = 25 * 1024 * 1024

export function ListView({
  meetings,
  settings,
  onChange,
}: {
  meetings: Meeting[]
  settings: Settings
  onChange: (m: Meeting) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [importError, setImportError] = useState('')
  const keysOk = hasKeys(settings)

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImportError('')
    if (file.size > MAX_UPLOAD) {
      setImportError('25MB보다 큰 파일은 아직 불러올 수 없어요. 앱에서 직접 녹음하면 길이 제한 없이 쓸 수 있어요.')
      return
    }
    const duration = await blobDuration(file)
    const now = new Date()
    const m: Meeting = {
      id: newId(),
      title: defaultTitle(now),
      createdAt: now.getTime(),
      durationSec: duration,
      mimeType: file.type,
      chunks: [file],
      chunkDurations: [duration],
      status: 'recorded',
      speakerNames: {},
    }
    await saveMeeting(m)
    onChange(m)
    if (keysOk) void processMeeting(m.id, onChange)
    go('meeting/' + m.id)
  }

  return (
    <>
      <header className="topbar">
        <h1>회의록</h1>
        <button className="icon-btn" onClick={() => go('settings')} aria-label="설정">
          ⚙︎
        </button>
      </header>

      {!keysOk && (
        <div className="notice">
          처음 쓰시나요? 정리 기능을 쓰려면 먼저{' '}
          <a href="#/settings">설정에서 API 키 두 개</a>를 넣어 주세요. 녹음은 키 없이도 할 수 있어요.
        </div>
      )}

      <button className="record-big" onClick={() => go('record')}>
        <span className="dot" />
        새 회의 녹음
      </button>

      <div className="list-head">
        <h2>지난 회의</h2>
        <button className="link-btn" onClick={() => fileRef.current?.click()}>
          녹음 파일 불러오기
        </button>
        <input ref={fileRef} type="file" accept="audio/*" hidden onChange={onImport} />
      </div>
      {importError && <div className="notice notice-error">{importError}</div>}

      {meetings.length === 0 ? (
        <p className="empty">아직 녹음한 회의가 없어요.</p>
      ) : (
        <ul className="meeting-list">
          {meetings.map((m) => (
            <li key={m.id}>
              <a href={`#/meeting/${m.id}`}>
                <div className="row1">
                  <span className="title">{m.title}</span>
                  <StatusBadge m={m} />
                </div>
                <div className="row2">
                  {formatDate(m.createdAt)} · {formatDuration(m.durationSec)}
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
