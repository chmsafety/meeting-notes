import OpenAI from 'openai'
import type { Segment } from './types'
import { decodeBlob, clipToWavDataUrl } from './audio'
import { fileExtension } from './recorder'

/**
 * OpenAI 음성 인식으로 받아쓰기 + 화자 구분.
 *
 * 화자 구분 모델(gpt-4o-transcribe-diarize)은 OpenAI가 2027-02-26에 종료한다고
 * 발표했다. 그 모델을 쓸 수 없으면 일반 받아쓰기 모델(gpt-transcribe)로
 * 받아쓰고, 화자 구분은 Claude가 문맥으로 추정한다(summarize.ts).
 */
const DIARIZE_MODEL = 'gpt-4o-transcribe-diarize'
const PLAIN_MODEL = 'gpt-transcribe'
const MAX_REFS = 4 // OpenAI가 받는 화자 견본 최대 개수

export interface TranscribeResult {
  segments: Segment[]
  diarized: boolean
}

interface SpeakerRef {
  id: string // "S1"...
  dataUrl: string
}

export async function transcribeMeeting(
  apiKey: string,
  chunks: Blob[],
  chunkDurations: number[],
  onProgress: (msg: string) => void,
): Promise<TranscribeResult> {
  const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true })
  const segments: Segment[] = []
  const refs: SpeakerRef[] = []
  let nextSpeaker = 1
  let diarized = true
  let offset = 0

  for (let i = 0; i < chunks.length; i++) {
    onProgress(`받아쓰는 중 (${i + 1}/${chunks.length})`)
    const blob = chunks[i]
    const file = new File([blob], `part-${i + 1}.${fileExtension(blob.type)}`, {
      type: blob.type || 'audio/webm',
    })

    let chunkSegs: { speaker: string; text: string; start: number; end: number }[] = []

    if (diarized) {
      try {
        const res = (await client.audio.transcriptions.create({
          file,
          model: DIARIZE_MODEL,
          language: 'ko',
          response_format: 'diarized_json',
          chunking_strategy: 'auto',
          ...(refs.length
            ? {
                known_speaker_names: refs.map((r) => r.id),
                known_speaker_references: refs.map((r) => r.dataUrl),
              }
            : {}),
        })) as OpenAI.Audio.TranscriptionDiarized
        chunkSegs = res.segments.map((s) => ({
          speaker: s.speaker,
          text: s.text,
          start: s.start,
          end: s.end,
        }))
      } catch (e) {
        if (isModelUnavailable(e)) {
          diarized = false
        } else {
          throw e
        }
      }
    }

    if (!diarized) {
      const res = await client.audio.transcriptions.create({
        file,
        model: PLAIN_MODEL,
        language: 'ko',
      })
      const text = (res as OpenAI.Audio.Transcription).text.trim()
      chunkSegs = text
        ? [{ speaker: '?', text, start: 0, end: chunkDurations[i] ?? 0 }]
        : []
    }

    // 이번 조각의 화자 라벨을 회의 전체에서 쓰는 id(S1, S2...)로 맞춘다.
    const known = new Set(refs.map((r) => r.id))
    const labelMap = new Map<string, string>()
    for (const s of chunkSegs) {
      if (!diarized) {
        labelMap.set(s.speaker, '?')
      } else if (known.has(s.speaker)) {
        labelMap.set(s.speaker, s.speaker)
      } else if (!labelMap.has(s.speaker)) {
        labelMap.set(s.speaker, `S${nextSpeaker++}`)
      }
    }

    // 새로 나온 화자는 견본을 잘라 다음 조각부터 같은 사람으로 알아보게 한다.
    if (diarized && i < chunks.length - 1 && refs.length < MAX_REFS) {
      const newIds = [...labelMap.entries()].filter(([, id]) => !known.has(id))
      if (newIds.length) {
        try {
          const buf = await decodeBlob(blob)
          for (const [label, id] of newIds) {
            if (refs.length >= MAX_REFS) break
            const best = chunkSegs
              .filter((s) => s.speaker === label && s.end - s.start >= 2)
              .sort((a, b) => b.end - b.start - (a.end - a.start))[0]
            if (!best) continue
            const end = Math.min(best.end, best.start + 10)
            refs.push({ id, dataUrl: clipToWavDataUrl(buf, best.start, end) })
          }
        } catch {
          // 견본을 못 만들면 다음 조각에서는 새 화자로 나올 수 있다(이름 바꾸기로 해결 가능)
        }
      }
    }

    for (const s of chunkSegs) {
      segments.push({
        speaker: labelMap.get(s.speaker) ?? s.speaker,
        text: s.text.trim(),
        start: offset + s.start,
        end: offset + s.end,
        chunk: i,
        chunkStart: s.start,
      })
    }
    offset += chunkDurations[i] ?? 0
  }

  return { segments: segments.filter((s) => s.text), diarized }
}

function isModelUnavailable(e: unknown): boolean {
  if (e instanceof OpenAI.NotFoundError) return true
  if (e instanceof OpenAI.BadRequestError) {
    const msg = String(e.message).toLowerCase()
    return msg.includes('model') && (msg.includes('not') || msg.includes('deprecat'))
  }
  return false
}
