import Anthropic from '@anthropic-ai/sdk'
import { betaJSONSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/json-schema'
import type { MeetingNotes, Segment } from './types'

function client(apiKey: string) {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(r).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function speakerLabel(id: string, names: Record<string, string>): string {
  if (names[id]) return names[id]
  const m = /^S(\d+)$/.exec(id)
  return m ? `화자 ${m[1]}` : '화자 ?'
}

function transcriptText(segments: Segment[], names: Record<string, string>) {
  return segments
    .map((s) => `[${formatTime(s.start)}] ${speakerLabel(s.speaker, names)}: ${s.text}`)
    .join('\n')
}

/** 거절(refusal) 시 서버가 다른 모델로 자동 재시도하도록 하는 설정 */
const FALLBACK = {
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
} as const

async function runJson<T>(
  apiKey: string,
  model: string,
  system: string,
  user: string,
  schema: Record<string, unknown>,
): Promise<T> {
  const stream = client(apiKey).beta.messages.stream({
    model,
    max_tokens: 64000,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: {
      effort: 'medium',
      format: betaJSONSchemaOutputFormat(schema as never),
    },
    betas: [...FALLBACK.betas],
    fallbacks: FALLBACK.fallbacks,
  })
  const msg = await stream.finalMessage()
  if (msg.stop_reason === 'refusal') {
    throw new Error('Claude가 이 내용의 정리를 거절했어요.')
  }
  if (msg.stop_reason === 'max_tokens') {
    throw new Error('회의가 너무 길어 정리 결과가 잘렸어요.')
  }
  const text = msg.content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { text: string }).text)
    .join('')
  return JSON.parse(text) as T
}

const NOTES_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'summary', 'decisions', 'actionItems'],
  properties: {
    title: { type: 'string', description: '회의 내용을 나타내는 짧은 제목 (20자 이내)' },
    summary: {
      type: 'array',
      items: { type: 'string' },
      description: '핵심 요약. 중요한 순서로 3~7개 문장',
    },
    decisions: {
      type: 'array',
      items: { type: 'string' },
      description: '회의에서 확정된 결정 사항. 없으면 빈 배열',
    },
    actionItems: {
      type: 'array',
      description: '누군가 해야 할 일. 없으면 빈 배열',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['task', 'owner', 'due'],
        properties: {
          task: { type: 'string' },
          owner: { type: ['string', 'null'], description: '담당자. 알 수 없으면 null' },
          due: { type: ['string', 'null'], description: '기한. 언급이 없으면 null' },
        },
      },
    },
  },
}

const NOTES_SYSTEM = `당신은 한국어 회의록을 정리하는 비서입니다.
대면 회의를 녹음해 자동으로 받아쓴 글이 주어집니다. 받아쓰기에는 잘못 알아들은 단어가 섞여 있을 수 있으니 문맥으로 바로잡아 이해하세요.
- 요약은 회의에 없던 사람이 읽고 바로 이해할 수 있게, 구체적인 숫자·이름·날짜를 살려 씁니다.
- 결정 사항은 회의에서 실제로 합의되거나 확정된 것만 적습니다. 논의만 하고 정하지 않은 것은 넣지 않습니다.
- 할 일은 누가 무엇을 언제까지 하기로 했는지 적습니다. 담당자는 받아쓰기에 나온 화자 이름이나 언급된 사람 이름을 씁니다.
- 모든 출력은 한국어로, 간결한 문장으로 씁니다.`

export async function summarizeMeeting(
  apiKey: string,
  model: string,
  segments: Segment[],
  names: Record<string, string>,
  createdAt: number,
): Promise<MeetingNotes> {
  const date = new Date(createdAt).toLocaleString('ko-KR')
  const user = `회의 일시: ${date}\n\n<받아쓰기>\n${transcriptText(segments, names)}\n</받아쓰기>`
  return runJson<MeetingNotes>(apiKey, model, NOTES_SYSTEM, user, NOTES_SCHEMA)
}

const SPLIT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['turns'],
  properties: {
    turns: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['speaker', 'text'],
        properties: {
          speaker: { type: 'integer', description: '화자 번호 (1부터)' },
          text: { type: 'string' },
        },
      },
    },
  },
}

/**
 * 화자 구분 없이 받아쓴 글을 Claude가 문맥으로 화자별로 나눈다.
 * (OpenAI 화자 구분 모델을 쓸 수 없을 때만 사용. 소리를 듣지 않고 글로만 추정하므로 정확도가 낮다.)
 */
export async function splitSpeakersWithClaude(
  apiKey: string,
  model: string,
  segments: Segment[],
): Promise<Segment[]> {
  const out: Segment[] = []
  for (const seg of segments) {
    const res = await runJson<{ turns: { speaker: number; text: string }[] }>(
      apiKey,
      model,
      `당신은 한국어 회의 받아쓰기를 말한 사람별로 나누는 도우미입니다. 화자 표시 없이 이어 붙은 글을 받아, 말투·호칭·질문과 대답의 흐름으로 화자가 바뀌는 곳을 찾아 나눕니다. 원문은 고치거나 빼지 말고 그대로 나눕니다. 같은 사람은 같은 번호로 표시합니다.`,
      seg.text,
      SPLIT_SCHEMA,
    )
    const total = res.turns.reduce((n, t) => n + t.text.length, 0) || 1
    let pos = 0
    const span = seg.end - seg.start
    for (const t of res.turns) {
      const start = seg.start + (span * pos) / total
      pos += t.text.length
      out.push({
        speaker: `S${t.speaker}`,
        text: t.text.trim(),
        start,
        end: seg.start + (span * pos) / total,
        chunk: seg.chunk,
        chunkStart: seg.chunkStart + (start - seg.start),
      })
    }
  }
  return out
}
