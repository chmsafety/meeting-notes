import { getMeeting, updateMeeting } from './db'
import { loadSettings } from './settings'
import { transcribeMeeting } from './transcribe'
import { splitSpeakersWithClaude, summarizeMeeting } from './summarize'
import type { Meeting } from './types'

const running = new Set<string>()

/** 녹음 → 받아쓰기 → Claude 정리. 이미 끝난 단계는 건너뛴다. */
export async function processMeeting(id: string, onChange: (m: Meeting) => void) {
  if (running.has(id)) return
  running.add(id)
  try {
    const settings = loadSettings()
    let m = await getMeeting(id)
    if (!m) return
    const set = async (patch: Partial<Meeting>) => {
      const next = await updateMeeting(id, patch)
      if (next) {
        m = next
        onChange(next)
      }
    }

    if (!m.transcript) {
      await set({ status: 'transcribing', progress: '받아쓰는 중', error: undefined })
      const res = await transcribeMeeting(
        settings.openaiKey,
        m.chunks,
        m.chunkDurations,
        (p) => void set({ progress: p }),
      )
      let segments = res.segments
      if (!res.diarized && segments.length) {
        await set({ progress: 'Claude가 말한 사람을 나누는 중' })
        segments = await splitSpeakersWithClaude(
          settings.anthropicKey,
          settings.claudeModel,
          segments,
        )
      }
      await set({ transcript: segments, diarized: res.diarized })
    }

    if (!m.transcript || m.transcript.length === 0) {
      await set({ status: 'error', progress: undefined, error: '녹음에서 말소리를 찾지 못했어요.' })
      return
    }

    await set({ status: 'summarizing', progress: 'Claude가 회의록을 정리하는 중', error: undefined })
    const notes = await summarizeMeeting(
      settings.anthropicKey,
      settings.claudeModel,
      m.transcript,
      m.speakerNames,
      m.createdAt,
    )
    await set({
      notes,
      title: m.title.startsWith('회의 ') && notes.title ? notes.title : m.title,
      status: 'done',
      progress: undefined,
    })
  } catch (e) {
    const next = await updateMeeting(id, {
      status: 'error',
      progress: undefined,
      error: friendlyError(e),
    })
    if (next) onChange(next)
  } finally {
    running.delete(id)
  }
}

export function isProcessing(id: string) {
  return running.has(id)
}

function friendlyError(e: unknown): string {
  const status = (e as { status?: number })?.status
  const msg = e instanceof Error ? e.message : String(e)
  if (status === 401) return 'API 키가 올바르지 않아요. 설정에서 키를 확인해 주세요.'
  if (status === 429) return '사용량 한도에 걸렸어요. 결제 정보나 잔액을 확인하고 잠시 뒤 다시 시도해 주세요.'
  if (status === 413) return '녹음 파일이 너무 커요.'
  if (!navigator.onLine) return '인터넷에 연결되어 있지 않아요. 연결 후 다시 시도해 주세요.'
  return `정리하다가 문제가 생겼어요: ${msg}`
}
