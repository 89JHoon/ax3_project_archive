'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'

export default function SupportLink({
  admin = false,
  notices = false,
}: {
  admin?: boolean
  notices?: boolean
}) {
  const [counts, set] = useState({ mine: 0, staff: 0, root: false })
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      if (document.hidden) return
      try {
        const r = await fetch('/api/support/unread', {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (r.ok) set(await r.json())
      } catch {
        /* Retry on focus. */
      }
    }
    void refresh()
    const timer = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  if (admin && !counts.root) return null
  const count = admin ? counts.staff : (counts.mine || 0) + (counts.staff || 0)
  if (notices && !count) return null
  return (
    <Link
      className="support-link"
      href={admin || (!counts.mine && counts.staff) ? '/support?inbox=1' : '/support'}
    >
      {admin ? '문의 관리' : notices ? '미확인 문의' : '문의하기'}
      {count > 0 && <b>{count}</b>}
    </Link>
  )
}
