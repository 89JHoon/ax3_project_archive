'use client'
import NoticeBell from '../NoticeBell'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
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
  }, [])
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
          <section className="my-profile">
            <div>
              <p>
                {data.track} · {data.role}
              </p>
              <h1>{data.name}님의 활동</h1>
            </div>
            <div className="flex gap-4 items-center">
              <Link href="/login">내 정보 수정</Link>
              {data.permission !== 'member' && (
                <Link href="/admin" className="solid">
                  프로젝트 관리
                </Link>
              )}
            </div>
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
