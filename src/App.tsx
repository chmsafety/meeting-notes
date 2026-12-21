import { useCallback, useEffect, useState } from 'react'
import { listMeetings, requestPersistentStorage } from './lib/db'
import { loadSettings } from './lib/settings'
import type { Meeting, Settings } from './lib/types'
import { ListView } from './components/ListView'
import { RecordView } from './components/RecordView'
import { MeetingView } from './components/MeetingView'
import { SettingsView } from './components/SettingsView'

type Route = { name: 'list' } | { name: 'record' } | { name: 'meeting'; id: string } | { name: 'settings' }

function parseHash(): Route {
  const h = location.hash.replace(/^#\/?/, '')
  if (h === 'record') return { name: 'record' }
  if (h === 'settings') return { name: 'settings' }
  if (h.startsWith('meeting/')) return { name: 'meeting', id: h.slice(8) }
  return { name: 'list' }
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseHash)
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [settings, setSettings] = useState<Settings>(loadSettings)

  const refresh = useCallback(async () => {
    setMeetings(await listMeetings())
  }, [])

  useEffect(() => {
    const onHash = () => setRoute(parseHash())
    window.addEventListener('hashchange', onHash)
    void refresh()
    void requestPersistentStorage()
    return () => window.removeEventListener('hashchange', onHash)
  }, [refresh])

  const onMeetingChange = useCallback((m: Meeting) => {
    setMeetings((prev) => {
      const i = prev.findIndex((x) => x.id === m.id)
      if (i < 0) return [m, ...prev]
      const next = prev.slice()
      next[i] = m
      return next
    })
  }, [])

  return (
    <div className="app">
      {route.name === 'list' && (
        <ListView meetings={meetings} settings={settings} onChange={onMeetingChange} />
      )}
      {route.name === 'record' && <RecordView onSaved={onMeetingChange} />}
      {route.name === 'meeting' && (
        <MeetingView
          meeting={meetings.find((m) => m.id === route.id)}
          settings={settings}
          onChange={onMeetingChange}
          onDeleted={refresh}
        />
      )}
      {route.name === 'settings' && (
        <SettingsView settings={settings} onSave={setSettings} />
      )}
    </div>
  )
}
