import Link from 'next/link'
import { Bell } from 'lucide-react'
import { useState, useEffect } from 'react'
export default function NoticeBell() {
  const [count, set] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      if (document.hidden) return
      try {
        const res = await fetch('/api/notifications?count=true', {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (res.ok) set(await res.json())
        else if (res.status === 401) set(0)
      } catch {
        /* Retry on the next interval. */
      }
    }
    void refresh()
    const timer = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      controller.abort()
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return (
    <Link
      className="notice-bell"
      href="/notifications"
      aria-label={'알림, 읽지 않은 알림 ' + count + '개'}
    >
      <Bell />
      {count > 0 && <b>{count > 99 ? '99+' : count}</b>}
    </Link>
  )
}
