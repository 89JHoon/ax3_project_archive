import { useState } from 'react'
import {
  Send,
  Lightbulb,
  Heart,
  MessageCircleQuestion,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
} from 'lucide-react'

export type Category = 'question' | 'cheer' | 'suggestion'
const labels = { all: '전체', cheer: '응원', question: '질문', suggestion: '제안' }
export type Comment = {
  track: string | null
  role: string | null
  category: Category
  id: number
  name: string
  body: string
  parent: number | null
}

type Props = {
  category: Category
  setCategory: (value: Category) => void
  comments: Comment[]
  name: string
  role: string
  busy: boolean
  parent: number
  reply: (id: number) => void
  body: string
  write: (s: string) => void
  submit: () => void
}

// The API returns parents before children. Keep deep conversations readable on mobile.
function RoleBadge({ role }: { role: string | null }) {
  return role ? (
    <small className="role-badge" data-role={role}>
      {role}
    </small>
  ) : null
}

function author(comment: Comment) {
  return [comment.track, comment.name].filter(Boolean).join(' · ')
}

function groupThreads(comments: Comment[]) {
  const threads: { question: Comment; replies: Comment[] }[] = []
  const byId = new Map<number, Comment>()
  const groups = new Map<number, Comment[]>()
  for (const comment of comments) {
    byId.set(comment.id, comment)
    const replies = comment.parent ? groups.get(comment.parent) : undefined
    if (replies) {
      replies.push(comment)
      groups.set(comment.id, replies)
    } else {
      const thread = { question: comment, replies: [] as Comment[] }
      threads.push(thread)
      groups.set(comment.id, thread.replies)
    }
  }
  return { threads, byId }
}

export default function Discussion({
  category,
  setCategory,
  comments,
  name,
  role,
  busy,
  parent,
  reply,
  body,
  write,
  submit,
}: Props) {
  const { threads, byId } = groupThreads(comments)
  const [filter, show] = useState<Category | 'all'>('all')
  const [expanded, setExpanded] = useState<Record<number, boolean>>({})
  const target = byId.get(parent)
  const visible = threads.filter((t) => filter === 'all' || t.question.category === filter)
  const totals = { all: threads.length, cheer: 0, question: 0, suggestion: 0 }
  for (const { question } of threads) totals[question.category]++
  function choose(next: Category | 'all') {
    show(next)
    reply(0)
    if (next !== 'all') setCategory(next)
  }

  const editor = (
    <div className="composer" key={parent}>
      {target ? (
        <div className="reply-context">
          <b>{author(target)}님에게 답글 작성 중</b>
          <button type="button" disabled={busy} onClick={() => reply(0)}>
            취소
          </button>
        </div>
      ) : (
        <div className="post-types">
          {(['cheer', 'question', 'suggestion'] as const).map((type) => (
            <button
              key={type}
              disabled={busy}
              className={type}
              aria-pressed={category === type}
              onClick={() => {
                setCategory(type)
                if (filter !== 'all') show(type)
              }}
            >
              {type === 'cheer' ? (
                <Heart />
              ) : type === 'suggestion' ? (
                <Lightbulb />
              ) : (
                <MessageCircleQuestion />
              )}
              {labels[type]} 쓰기
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (body.trim() && !busy) submit()
        }}
      >
        <textarea
          required
          rows={2}
          maxLength={800}
          autoFocus={!!target}
          disabled={busy}
          aria-label={target ? '답글' : labels[category]}
          value={body}
          onChange={(event) => write(event.target.value)}
          placeholder={
            target
              ? '답글을 남겨 주세요'
              : category === 'cheer'
                ? '어떤 점이 좋았나요? 팀에 응원을 보내 주세요.'
                : category === 'suggestion'
                  ? '어떤 점을 더해 보면 좋을까요?'
                  : '프로젝트에서 궁금한 점을 물어보세요.'
          }
        />
        <div className="send-row">
          <span>
            {name ? (
              <>
                {name}
                <RoleBadge role={role} /> (공개)
              </>
            ) : (
              '로그인 후 등록할 수 있어요.'
            )}
          </span>
          <button disabled={busy || !body.trim()}>
            <Send />
            {target ? '답글' : labels[category]} 등록
          </button>
        </div>
      </form>
    </div>
  )

  function message(c: Comment, root: number) {
    const original = c.parent ? byId.get(c.parent) : undefined
    return (
      <div className={original ? 'response' : 'post'} key={c.id} id={'comment-' + c.id}>
        <div className="author">
          <span aria-hidden>{c.name.slice(0, 1)}</span>
          <strong>
            {c.track && <em className="track-label">{c.track} · </em>}
            {c.name}
            <RoleBadge role={c.role} />
          </strong>
          {!original && <b className={c.category}>{labels[c.category]}</b>}
        </div>
        {original && (
          <a className="quoted" href={'#comment-' + original.id}>
            ↳ {author(original)} · {original.body}
          </a>
        )}
        <p>{c.body}</p>
        {parent === c.id ? (
          editor
        ) : (
          <button
            className="respond"
            disabled={busy}
            onClick={() => {
              setExpanded((old) => ({ ...old, [root]: true }))
              reply(c.id)
            }}
          >
            <CornerDownRight />
            {original ? '답글 달기' : '댓글 달기'}
          </button>
        )}
      </div>
    )
  }

  return (
    <section id="questions" className="discussion">
      <h2>응원 · 질문 · 제안</h2>
      <p className="role-note">이름 옆 배지는 작성자가 직접 선택한 구분이에요.</p>
      <div className="filters" role="group" aria-label="글 종류">
        {(['all', 'cheer', 'question', 'suggestion'] as const).map((key) => (
          <button
            key={key}
            disabled={busy}
            aria-pressed={filter === key}
            onClick={() => choose(key)}
          >
            {labels[key]} <span>{totals[key]}</span>
          </button>
        ))}
      </div>
      {target ? (
        <button disabled={busy} className="respond" onClick={() => reply(0)}>
          새 글 쓰기
        </button>
      ) : (
        editor
      )}
      {!visible.length && (
        <p className="empty-posts">
          {filter === 'all'
            ? '팀에 첫 메시지를 남겨 주세요.'
            : '아직 ' + labels[filter] + ' 글이 없어요.'}
        </p>
      )}
      {visible.reverse().map(({ question, replies }) => {
        const open = expanded[question.id] ?? replies.length <= 3
        const toggle = () => {
          if (open && replies.some((r) => r.id === parent)) reply(0)
          setExpanded((old) => ({ ...old, [question.id]: !open }))
        }
        return (
          <section className="conversation" key={question.id}>
            {message(question, question.id)}
            {replies.length > 0 && (
              <>
                <button
                  className="fold"
                  disabled={busy}
                  aria-expanded={open}
                  aria-controls={'replies-' + question.id}
                  onClick={toggle}
                >
                  {open ? <ChevronUp /> : <ChevronDown />}댓글 {replies.length}개{' '}
                  {open ? '접기' : '펼치기'}
                </button>
                <div id={'replies-' + question.id} hidden={!open} className="responses">
                  {open && replies.map((c) => message(c, question.id))}
                  {open && replies.length > 3 && (
                    <button
                      className="fold"
                      disabled={busy}
                      onClick={() => {
                        toggle()
                        document
                          .getElementById('comment-' + question.id)
                          ?.scrollIntoView({ block: 'start' })
                      }}
                    >
                      <ChevronUp />
                      댓글 접기
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        )
      })}
    </section>
  )
}
