'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { Flag, Megaphone } from 'lucide-react'

type Notice = { id: number; title: string; body: string; updated: number }
type Report = {
  id: number
  project: number
  comment: number | null
  title: string
  body: string | null
  status: string
  reason: string
  created: number
  published: boolean
}
const date = (n: number) => new Date(n * 1000).toLocaleDateString('ko-KR')

export function Announcements({ headers }: { headers?: Record<string, string> }) {
  const [rows, set] = useState<Notice[]>([])
  const [revision, refresh] = useState(0)
  const [draft, edit] = useState<Notice | null>(null)
  const [busy, lock] = useState(false)
  const [error, warn] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/announcements', { cache: 'no-store', signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then(set)
      .catch(() => {
        if (!controller.signal.aborted) warn('공지를 불러오지 못했어요.')
      })
    return () => controller.abort()
  }, [revision])
  async function save(data: FormData | null, id: number) {
    if (busy || (!data && !confirm('공지를 영구 삭제할까요?'))) return
    lock(true)
    warn('')
    try {
      const r = await fetch('/api/manage/announcements' + (data ? '?nid=' + id : '/' + id), {
        headers,
        method: data ? 'POST' : 'DELETE',
        body: data ? JSON.stringify(Object.fromEntries(data)) : undefined,
      })
      if (!r.ok) throw Error()
      edit(null)
      refresh((n) => n + 1)
    } catch {
      warn('처리할 수 없어요. 내용과 권한을 확인해 주세요.')
    } finally {
      lock(false)
    }
  }
  if (!headers && !rows.length) return null
  return (
    <section className="archive-news" aria-label="공지사항">
      {headers && (
        <>
          <h1>공지사항</h1>
          <form
            key={(draft?.id || 0) + '-' + revision}
            className="my-5 grid gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void save(new FormData(e.currentTarget), draft?.id || 0)
            }}
          >
            <input
              name="title"
              aria-label="공지 제목"
              placeholder="공지 제목"
              maxLength={100}
              required
              defaultValue={draft?.title}
            />
            <textarea
              name="body"
              rows={4}
              aria-label="공지 내용"
              placeholder="공개할 내용을 입력하세요"
              maxLength={3000}
              required
              defaultValue={draft?.body}
            />
            <div className="flex gap-3">
              {draft && (
                <button type="button" onClick={() => edit(null)}>
                  취소
                </button>
              )}
              <button disabled={busy} className="solid">
                {draft ? '수정 저장' : '공지 게시'}
              </button>
            </div>
          </form>
          <p role="alert">{error}</p>
        </>
      )}
      {rows.map((n) => (
        <details key={n.id}>
          <summary>
            <Megaphone aria-hidden />
            <b>{n.title}</b>
            <small>{date(n.updated)}</small>
          </summary>
          <p>{n.body}</p>
          {headers && (
            <div className="flex gap-5 py-3">
              <button
                disabled={busy}
                onClick={() => {
                  edit(n)
                  window.scrollTo(0, 0)
                }}
              >
                수정
              </button>
              <button className="text-rose-700" disabled={busy} onClick={() => save(null, n.id)}>
                삭제
              </button>
            </div>
          )}
        </details>
      ))}
    </section>
  )
}

export function ReportButton({
  project,
  comment,
  logged,
}: {
  project: number
  comment?: number
  logged: boolean
}) {
  const [open, toggle] = useState(false)
  const [message, notify] = useState('')
  const [busy, lock] = useState(false)
  const [done, finish] = useState(false)
  const title = comment ? '댓글 신고' : '프로젝트 신고'
  return (
    <div className="report-box">
      {!done && (
        <button type="button" aria-expanded={open} onClick={() => toggle(!open)}>
          <Flag aria-hidden />
          {open ? '신고 취소' : title}
        </button>
      )}
      {open &&
        (logged ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const reason = new FormData(e.currentTarget).get('reason')
              lock(true)
              try {
                const r = await fetch('/api/reports', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ project, comment, reason }),
                })
                if (r.ok || r.status === 409) {
                  finish(true)
                  toggle(false)
                  notify(r.ok ? '신고를 접수했어요.' : '이미 접수된 신고예요.')
                } else
                  notify(
                    r.status === 429
                      ? '신고가 많아요. 1분 뒤 다시 시도해 주세요.'
                      : r.status === 403
                        ? '본인 글이나 작품은 신고할 수 없어요.'
                        : '로그인과 게시 상태를 확인해 주세요.',
                  )
              } catch {
                notify('전송에 실패했어요. 다시 시도해 주세요.')
              } finally {
                lock(false)
              }
            }}
          >
            <select name="reason" aria-label={title + ' 사유'} required defaultValue="">
              <option value="" disabled>
                신고 사유 선택
              </option>
              {['스팸·광고', '욕설·괴롭힘', '개인정보 노출', '권리 침해', '기타'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <button disabled={busy}>신고 접수</button>
          </form>
        ) : (
          <Link href="/login">로그인 후 신고할 수 있어요 ↗</Link>
        ))}
      {message && <span role="status">{message}</span>}
    </div>
  )
}

export function Reports({ headers }: { headers: Record<string, string> }) {
  const [rows, set] = useState<Report[]>([])
  const [busy, lock] = useState(false)
  const [message, notify] = useState('')
  const [revision, refresh] = useState(0)
  const [closed, show] = useState(false)
  const token = headers.Authorization
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/manage/reports', {
      headers: token ? { Authorization: token } : {},
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then(set)
      .catch(() => {
        if (!controller.signal.aborted) notify('신고 내역을 불러오지 못했어요.')
      })
    return () => controller.abort()
  }, [token, revision])
  async function resolve(row: Report, action: string) {
    if (
      !confirm(
        action === 'dismiss'
          ? '조치 없이 반려할까요?'
          : row.comment
            ? '댓글 본문이 삭제되며 답글은 유지돼요. 처리할까요?'
            : '작품이 비공개로 전환돼요. 처리할까요?',
      )
    )
      return
    lock(true)
    try {
      const r = await fetch('/api/manage/reports/' + row.id + '/' + action, {
        method: 'POST',
        headers,
      })
      if (!r.ok) throw Error()
      notify('처리했어요.')
      refresh((n) => n + 1)
    } catch {
      notify('신고 상태와 권한을 확인해 주세요.')
    } finally {
      lock(false)
    }
  }
  const visible = rows.filter((r) => (r.status !== '접수') === closed)
  return (
    <section>
      <h1>신고 관리</h1>
      <div className="member-tabs">
        {['검토 대기', '처리 내역'].map((v, i) => (
          <button key={v} aria-pressed={closed === !!i} onClick={() => show(!!i)}>
            {v}
          </button>
        ))}
      </div>
      <p role="status">{message}</p>
      {!visible.length && <p>해당 신고가 없어요.</p>}
      {visible.map((r) => (
        <article key={r.id} className="my-4 rounded-xl bg-slate-50 p-4 wrap-anywhere">
          <small>
            {date(r.created)} · {r.reason} · {r.status}
          </small>
          <h2 className="text-lg!">
            {r.title} · {r.comment ? '댓글' : '프로젝트'}
          </h2>
          {r.comment && <p>{r.body || '삭제된 댓글'}</p>}
          {r.published && (
            <Link
              className="underline"
              target="_blank"
              href={'/projects/' + r.project + (r.comment ? '#comment-' + r.comment : '')}
            >
              원문 확인 ↗
            </Link>
          )}
          {!closed && (
            <div className="mt-3 flex flex-wrap gap-4">
              <button disabled={busy} onClick={() => resolve(r, 'dismiss')}>
                반려
              </button>
              <button disabled={busy} className="text-rose-700" onClick={() => resolve(r, 'hide')}>
                {r.comment ? '댓글 삭제' : '프로젝트 비공개'}
              </button>
            </div>
          )}
        </article>
      ))}
    </section>
  )
}
