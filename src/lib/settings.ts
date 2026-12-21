import type { Settings } from './types'

const KEY = 'meeting-notes-settings'
export const DEFAULT_CLAUDE_MODEL = 'claude-opus-5-5'

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>
      return {
        openaiKey: s.openaiKey ?? '',
        anthropicKey: s.anthropicKey ?? '',
        claudeModel: s.claudeModel || DEFAULT_CLAUDE_MODEL,
      }
    }
  } catch {
    // 손상된 값은 무시하고 기본값 사용
  }
  return { openaiKey: '', anthropicKey: '', claudeModel: DEFAULT_CLAUDE_MODEL }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s))
}

export function hasKeys(s: Settings) {
  return s.openaiKey.trim() !== '' && s.anthropicKey.trim() !== ''
}
