'use client'
import NoticeBell from '../NoticeBell'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import Login from '../Login'
import { ArrowUpRight, Pencil, CheckCircle2 } from 'lucide-react'
import './me.css'

type Row = {
  id: number
  title: string
  published?: boolean
  shared?: boolean
  cid?: number
  body?: string
  parent?: number
  category?: 'question' | 'suggestion' | 'cheer'
}
type Activity = {
  name: string
  track: string
  role: string
  permission: string
  projects: Row[]
  likes: Row[]
  comments: Row[]
}
const tabs = { projects: '내 프로젝트', likes: '좋아요', comments: '작성한 글' }
function label(row: Row) {
  if (row.cid)
    return row.parent
      ? '답글'
      : row.category === 'question'
        ? '질문'
        : row.category === 'cheer'
          ? '응원'
          : '제안'
  if (row.published === undefined) return '좋아요'
  return (row.shared ? '공동 관리' : '직접 등록') + ' · ' + (row.published ? '공개' : '비공개')
}
export default function MyPage() {
  const [data, set] = useState<Activity | null>(null)
  const [error, report] = useState('')
  const [editing, edit] = useState(false)
  const [revision, refresh] = useState(0)
  const [tab, choose] = useState<keyof typeof tabs>('projects')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/me', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) return report('로그인 후 내 활동을 확인할 수 있어요.')
        if (!res.ok) throw Error()
        set(await res.json())
      })
      .catch(() => {
        if (!controller.signal.aborted) report('내 활동을 불러오지 못했어요.')
      })
    return () => controller.abort()
  }, [revision])
  return (
    <main className="my-page">
      <header>
        <Link href="/" className="logo">
          AX³
        </Link>
        {data && <NoticeBell />}
        <Link href="/">아카이브 ↗</Link>
      </header>
      {!data ? (
        <p>
          {error || '내 활동을 불러오는 중…'} {error && <Link href="/login">로그인</Link>}
        </p>
      ) : (
        <>
          <section className="profile-card">
            <div className="my-profile">
              <div className="profile-id">
                <span className="profile-initial" aria-hidden>
                  {Array.from(data.name)[0]}
                </span>
                <div>
                  <p>
                    {data.track && (
                      <>
                        <span>{data.track}</span> ·{' '}
                      </>
                    )}
                    {data.role}
                  </p>
                  <h1>{data.name}님의 활동</h1>
                </div>
              </div>
              <div className="profile-actions">
                <button
                  className="edit-profile"
                  type="button"
                  aria-expanded={editing}
                  aria-controls="profile-panel"
                  onClick={() => edit(!editing)}
                >
                  <Pencil size={16} aria-hidden />내 정보 수정
                </button>
                {data.permission !== 'member' && (
                  <Link href="/admin" className="solid">
                    {data.permission === 'root' ? '최고 관리자 페이지' : '프로젝트 관리'}
                  </Link>
                )}
              </div>
            </div>
            <div id="profile-panel" hidden={!editing}>
              {editing && (
                <Login
                  cancel={() => edit(false)}
                  done={() => {
                    edit(false)
                    report('')
                    refresh((n) => n + 1)
                  }}
                />
              )}
              {editing && data.permission !== 'root' && <Withdrawal />}
            </div>
            {!editing && revision > 0 && (
              <p role="status" className="profile-saved">
                <CheckCircle2 size={16} />
                {error || '내 정보를 저장했어요.'}
              </p>
            )}
          </section>
          <nav aria-label="내 활동">
            {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
              <button key={k} aria-pressed={k === tab} onClick={() => choose(k)}>
                {tabs[k]} {data[k].length}
              </button>
            ))}
          </nav>
          {!data[tab].length && (
            <section className="text-center py-16">
              <p>아직 표시할 활동이 없어요.</p>
              <Link className="solid mt-4" href="/">
                프로젝트 둘러보기
              </Link>
            </section>
          )}
          {data[tab].map((row) => (
            <Link
              key={row.cid ?? row.id}
              className="activity-row"
              href={
                row.published === false
                  ? '/admin'
                  : '/projects/' + row.id + (row.cid ? '#comment-' + row.cid : '')
              }
            >
              <div>
                <small>{label(row)}</small>
                <h2>{row.title}</h2>
                {row.body && <p>{row.body}</p>}
              </div>
              <ArrowUpRight />
            </Link>
          ))}
        </>
      )}
    </main>
  )
}

function Withdrawal() {
  const [busy, lock] = useState(false)
  const [error, warn] = useState('')
  return (
    <details className="mt-6 border-t border-slate-200 pt-4 text-sm">
      <summary className="cursor-pointer text-rose-700">회원 탈퇴</summary>
      <p className="my-3">
        모든 기기에서 로그아웃되고 좋아요와 관리 권한은 복원되지 않아요. 댓글과 참여 프로젝트는
        남으며 연결된 이름은 익명으로 바뀌어요. 본문과 직접 입력한 개인정보는 미리 지워 주세요. 30일
        안에 운영진에게 복구를 요청할 수 있어요.
      </p>
      <form
        className="flex flex-wrap gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const confirm = String(new FormData(e.currentTarget).get('confirm'))
          if (
            busy ||
            confirm !== '탈퇴' ||
            !window.confirm('정말 탈퇴할까요? 좋아요와 관리 권한은 즉시 사라져요.')
          )
            return
          lock(true)
          warn('')
          try {
            const r = await fetch('/api/auth/withdraw', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-AX-Action': 'withdraw' },
              body: JSON.stringify({ confirm }),
            })
            if (!r.ok) throw Error()
            window.location.replace('/')
          } catch {
            warn('탈퇴하지 못했어요. 로그인 상태를 확인해 주세요.')
            lock(false)
          }
        }}
      >
        <label>
          확인을 위해 ‘탈퇴’를 입력하세요
          <input
            className="mt-2 block w-full rounded-lg border bg-white p-2 text-slate-900"
            name="confirm"
            required
            pattern="탈퇴"
            autoComplete="off"
          />
        </label>
        <button disabled={busy} className="self-end rounded-lg bg-rose-700 px-4 py-2 text-white">
          탈퇴하기
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
