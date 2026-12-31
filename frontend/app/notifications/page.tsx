'use client'
import SupportLink from '../SupportLink'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import '../me/me.css'
type Notice = {
  pid: number
  comment: number
  title: string
  name: string
  parent: number | null
  body: string
  seen: boolean
}
export default function Notifications() {
  const [rows, set] = useState<Notice[] | null>(null)
  const [error, report] = useState('')
  const [only, filter] = useState(false)
  const router = useRouter()
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/notifications', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace('/login')
          return
        }
        if (!res.ok) throw Error()
        set(await res.json())
      })
      .catch(() => {
        if (!controller.signal.aborted) report('알림을 불러오지 못했어요.')
      })
    return () => controller.abort()
  }, [router])
  async function read(row?: Notice) {
    try {
      if (!row?.seen) {
        const res = await fetch('/api/notifications/read?cid=' + (row?.comment ?? 0), {
          method: 'POST',
        })
        if (!res.ok) throw Error()
        set(
          (old) =>
            old?.map((n) => (!row || n.comment === row.comment ? { ...n, seen: true } : n)) ?? null,
        )
      }
      if (row) router.push('/projects/' + row.pid + '#comment-' + row.comment)
    } catch {
      report('알림을 읽지 못했어요. 다시 시도해 주세요.')
    }
  }
  const unseen = rows?.filter((n) => !n.seen) ?? []
  const visible = only ? unseen : rows
  return (
    <main className="my-page">
      <header>
        <Link className="logo" href="/">
          AX³
        </Link>
        <Link href="/me">내 활동 ↗</Link>
      </header>
      <section className="my-profile">
        <div>
          <h1>알림</h1>
          <p>내 프로젝트의 질문과 답글, 내 글에 달린 답글이에요.</p>
        </div>
        {!!unseen.length && (
          <button className="solid" onClick={() => read()}>
            모두 읽음
          </button>
        )}
      </section>
      <SupportLink notices />
      <nav>
        <button aria-pressed={!only} onClick={() => filter(false)}>
          전체
        </button>
        <button aria-pressed={only} onClick={() => filter(true)}>
          읽지 않음 {unseen.length}
        </button>
      </nav>
      <p role="status">
        {error || (!visible ? '불러오는 중…' : !visible.length ? '새 알림이 없어요.' : '')}
      </p>
      {visible?.map((row) => (
        <button
          key={row.comment}
          onClick={() => read(row)}
          className="activity-row w-full text-left"
        >
          <span>
            <small>
              {!row.seen && '● 새 알림 · '}
              {row.title}
            </small>
            <strong className="block my-1">
              {row.name}님이 {row.parent ? '답글을 남겼어요' : '질문을 남겼어요'}
            </strong>
            <span className="text-slate-600 line-clamp-2">{row.body}</span>
          </span>
        </button>
      ))}
    </main>
  )
}
