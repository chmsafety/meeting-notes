import type { Meeting } from '../lib/types'

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

export function defaultTitle(d: Date) {
  return `회의 ${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function formatDate(ts: number) {
  return new Date(ts).toLocaleString('ko-KR', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDuration(sec: number) {
  const m = Math.round(sec / 60)
  if (m < 1) return '1분 미만'
  if (m < 60) return `${m}분`
  return `${Math.floor(m / 60)}시간 ${m % 60}분`
}

export function StatusBadge({ m }: { m: Meeting }) {
  const map: Record<Meeting['status'], [string, string]> = {
    recorded: ['정리 대기', 'badge-wait'],
    transcribing: ['받아쓰는 중', 'badge-work'],
    summarizing: ['정리하는 중', 'badge-work'],
    done: ['정리 완료', 'badge-done'],
    error: ['문제 발생', 'badge-error'],
  }
  const [label, cls] = map[m.status]
  return <span className={`badge ${cls}`}>{label}</span>
}

export function BackButton({ to = '' }: { to?: string }) {
  return (
    <button className="icon-btn" onClick={() => (location.hash = '/' + to)} aria-label="뒤로">
      ‹
    </button>
  )
}

export function go(path: string) {
  location.hash = '/' + path
}
