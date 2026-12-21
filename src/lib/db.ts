import { openDB, type IDBPDatabase } from 'idb'
import type { Meeting } from './types'

const DB_NAME = 'meeting-notes'
const STORE = 'meetings'

let dbPromise: Promise<IDBPDatabase> | null = null

function db() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(d) {
        const s = d.createObjectStore(STORE, { keyPath: 'id' })
        s.createIndex('createdAt', 'createdAt')
      },
    })
  }
  return dbPromise
}

export async function listMeetings(): Promise<Meeting[]> {
  const all = (await (await db()).getAll(STORE)) as Meeting[]
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

export async function getMeeting(id: string): Promise<Meeting | undefined> {
  return (await db()).get(STORE, id) as Promise<Meeting | undefined>
}

export async function saveMeeting(m: Meeting): Promise<void> {
  await (await db()).put(STORE, m)
}

export async function updateMeeting(
  id: string,
  patch: Partial<Meeting>,
): Promise<Meeting | undefined> {
  const d = await db()
  const tx = d.transaction(STORE, 'readwrite')
  const cur = (await tx.store.get(id)) as Meeting | undefined
  if (!cur) {
    await tx.done
    return undefined
  }
  const next = { ...cur, ...patch }
  await tx.store.put(next)
  await tx.done
  return next
}

export async function deleteMeeting(id: string): Promise<void> {
  await (await db()).delete(STORE, id)
}

/** 브라우저가 저장 공간을 임의로 지우지 않도록 요청 */
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist()
    }
  } catch {
    // 지원하지 않는 브라우저는 무시
  }
}
