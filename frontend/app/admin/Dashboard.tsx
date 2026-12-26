import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Users, Layers, Heart, MessagesSquare, RefreshCw } from 'lucide-react'
import { type Topic, topicLabel } from '../topics'
type Summary = {
  members: number
  published: number
  private: number
  trash: number
  projects: { id: number; title: string; stage: number; likes: number; comments: number }[]
}
export default function Dashboard({ token, topics }: { token: string; topics: Topic[] }) {
  const [data, set] = useState<Summary | null>(null)
  const [retry, refresh] = useState(0)
  const [error, report] = useState('')
  const [order, sort] = useState<'likes' | 'comments'>('likes')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/manage/dashboard', {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        set(await r.json())
      })
      .catch(() => {
        if (!controller.signal.aborted)
          report('통계를 불러오지 못했어요. 로그인 상태를 확인하세요.')
      })
    return () => controller.abort()
  }, [token, retry])
  const projects = data?.projects ?? []
  const stats = [
    { label: '가입 회원', value: data?.members, Icon: Users },
    { label: '공개 프로젝트', value: data?.published, Icon: Layers },
    { label: '좋아요', value: projects.reduce((n, p) => n + p.likes, 0), Icon: Heart },
    {
      label: '글과 답글',
      value: projects.reduce((n, p) => n + p.comments, 0),
      Icon: MessagesSquare,
    },
  ]
  const top = [...projects]
    .sort((a, b) => b[order] - a[order])
    .filter((p) => p[order] > 0)
    .slice(0, 5)
  return (
    <section className="dashboard">
      <div className="admin-line">
        <h1>아카이브 현황</h1>
        <button
          onClick={() => {
            set(null)
            report('')
            refresh((n) => n + 1)
          }}
        >
          <RefreshCw />
          새로고침
        </button>
      </div>
      {!data ? (
        <p role="status">{error || '통계 불러오는 중…'}</p>
      ) : (
        <>
          <div className="metrics">
            {stats.map(({ label, value, Icon }) => (
              <div key={label}>
                <Icon />
                <p>{label}</p>
                <strong>{value?.toLocaleString('ko-KR')}</strong>
              </div>
            ))}
          </div>
          <p>
            참여 수치는 공개 프로젝트 기준이에요. 비공개 {data.private}개 · 휴지통 {data.trash}개
          </p>
          <div className="summary-grid">
            <section>
              <h2>주제별 공개 프로젝트</h2>
              {topics.map((t) => {
                const count = projects.filter((p) => p.stage === t.id).length
                return (
                  <div className="topic-count" key={t.id}>
                    <div className="admin-line">
                      <span>{topicLabel(t)}</span>
                      <b>{count}</b>
                    </div>
                    <div>
                      <i style={{ width: (100 * count) / Math.max(projects.length, 1) + '%' }} />
                    </div>
                  </div>
                )
              })}
            </section>
            <section>
              <div className="admin-line">
                <h2>참여 순위</h2>
                <select
                  aria-label="순위 기준"
                  value={order}
                  onChange={(e) => sort(e.target.value === 'likes' ? 'likes' : 'comments')}
                >
                  <option value="likes">좋아요순</option>
                  <option value="comments">댓글순</option>
                </select>
              </div>
              {!top.length && <p className="mt-6">아직 집계된 참여가 없어요.</p>}
              {top.map((p, i) => (
                <Link className="rank" key={p.id} href={'/projects/' + p.id}>
                  <b>{i + 1}</b>
                  <span>{p.title}</span>
                  <small>
                    {order === 'likes' ? <Heart /> : <MessagesSquare />}
                    {p[order]}
                  </small>
                </Link>
              ))}
            </section>
          </div>
        </>
      )}
    </section>
  )
}
