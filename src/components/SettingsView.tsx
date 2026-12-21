import { useState } from 'react'
import type { Settings } from '../lib/types'
import { DEFAULT_CLAUDE_MODEL, saveSettings } from '../lib/settings'
import { BackButton, go } from './common'

export function SettingsView({
  settings,
  onSave,
}: {
  settings: Settings
  onSave: (s: Settings) => void
}) {
  const [s, setS] = useState(settings)
  const [show, setShow] = useState(false)

  function save() {
    const next = {
      openaiKey: s.openaiKey.trim(),
      anthropicKey: s.anthropicKey.trim(),
      claudeModel: s.claudeModel.trim() || DEFAULT_CLAUDE_MODEL,
    }
    saveSettings(next)
    onSave(next)
    go('')
  }

  return (
    <>
      <header className="topbar">
        <BackButton />
        <h1>설정</h1>
        <span />
      </header>

      <div className="form">
        <label>
          <span className="label">OpenAI API 키 (받아쓰기·화자 구분)</span>
          <input
            type={show ? 'text' : 'password'}
            value={s.openaiKey}
            placeholder="sk-..."
            autoComplete="off"
            onChange={(e) => setS({ ...s, openaiKey: e.target.value })}
          />
          <span className="help">
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
              platform.openai.com/api-keys
            </a>
            에서 만들 수 있어요.
          </span>
        </label>

        <label>
          <span className="label">Claude API 키 (요약·결정 사항·할 일 정리)</span>
          <input
            type={show ? 'text' : 'password'}
            value={s.anthropicKey}
            placeholder="sk-ant-..."
            autoComplete="off"
            onChange={(e) => setS({ ...s, anthropicKey: e.target.value })}
          />
          <span className="help">
            <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
              platform.claude.com
            </a>
            에서 만들 수 있어요. (claude.ai 구독과는 별도로 결제돼요)
          </span>
        </label>

        <label className="check">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> 키 보이기
        </label>

        <details>
          <summary>고급 설정</summary>
          <label>
            <span className="label">Claude 모델</span>
            <input
              value={s.claudeModel}
              onChange={(e) => setS({ ...s, claudeModel: e.target.value })}
            />
            <span className="help">기본값: {DEFAULT_CLAUDE_MODEL}</span>
          </label>
        </details>

        <button className="btn" onClick={save}>
          저장
        </button>

        <div className="info">
          <p>
            🔒 키와 회의 기록은 이 기기의 이 브라우저 안에만 저장돼요. 다른 기기에서 쓰려면 그 기기에서도 키를 넣어야
            하고, 회의 기록은 기기끼리 옮겨지지 않아요.
          </p>
          <p>
            🎙️ 정리할 때만 녹음이 OpenAI(받아쓰기)로, 받아쓴 글이 Claude(정리)로 보내져요. 두 회사 모두 API로 받은
            내용을 AI 학습에 쓰지 않아요.
          </p>
          <p>⚠️ 브라우저의 "방문 기록·사이트 데이터 삭제"를 하면 회의 기록도 함께 지워져요.</p>
        </div>
      </div>
    </>
  )
}
