import { useEffect, useState } from 'react'
import type { Comment } from '../Discussion'
type Item = { project: { title: string }; comments: Comment[] }
export default function Moderation({ headers }: { headers: Record<string, string> }) {
  const [rows, set] = useState<(Comment & { title: string })[]>([])
  const [error, report] = useState('')
  const [query, search] = useState('')
  useEffect(() => {
    fetch('/api/archive', { cache: 'no-store' })
      .then((r) => r.json())
      .then(({ items }: { items: Item[] }) =>
        set(
          items
            .flatMap((i) =>
              i.comments.filter((c) => !c.deleted).map((c) => ({ ...c, title: i.project.title })),
            )
            .sort((a, b) => b.id - a.id),
        ),
      )
      .catch(() => report('댓글을 불러오지 못했어요.'))
  }, [])
  async function remove(id: number) {
    if (!confirm('이 댓글을 삭제할까요? 답글은 유지돼요.')) return
    try {
      const res = await fetch('/api/manage/comments/' + id, { method: 'DELETE', headers })
      if (!res.ok) throw Error()
      set((old) => old.filter((c) => c.id !== id))
    } catch {
      report('삭제하지 못했어요. 권한을 확인해 주세요.')
    }
  }
  return (
    <section>
      <h1>공개 프로젝트 댓글</h1>
      <input
        type="search"
        placeholder="프로젝트, 작성자, 댓글 검색"
        aria-label="댓글 검색"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <p role="status">{error}</p>
      {rows
        .filter((c) => [c.title, c.name, c.body].join(' ').includes(query.trim()))
        .map((c) => (
          <div key={c.id} className="admin-line project-row">
            <div>
              <p>
                {c.title} · {c.name}
              </p>
              {c.body}
            </div>
            <button className="danger" onClick={() => remove(c.id)}>
              삭제
            </button>
          </div>
        ))}
    </section>
  )
}
