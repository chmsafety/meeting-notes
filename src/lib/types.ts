export type MeetingStatus =
  | 'recorded'
  | 'transcribing'
  | 'summarizing'
  | 'done'
  | 'error'

/** 받아쓰기 한 구간. start/end는 회의 시작부터의 초. */
export interface Segment {
  speaker: string // 내부 화자 id (예: "S1")
  text: string
  start: number
  end: number
  chunk: number // 몇 번째 녹음 조각인지 (재생 위치 찾기용)
  chunkStart: number // 조각 안에서의 시작 초
}

export interface ActionItem {
  task: string
  owner: string | null
  due: string | null
}

export interface MeetingNotes {
  title: string
  summary: string[]
  decisions: string[]
  actionItems: ActionItem[]
}

export interface Meeting {
  id: string
  title: string
  createdAt: number
  durationSec: number
  mimeType: string
  chunks: Blob[]
  chunkDurations: number[]
  status: MeetingStatus
  progress?: string
  error?: string
  transcript?: Segment[]
  /** 화자 id → 사용자가 붙인 이름 */
  speakerNames: Record<string, string>
  notes?: MeetingNotes
  /** 받아쓰기에 화자 구분 모델을 썼는지 */
  diarized?: boolean
}

export interface Settings {
  openaiKey: string
  anthropicKey: string
  claudeModel: string
}
