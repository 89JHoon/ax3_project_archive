'use client'
import SupportLink from './SupportLink'
import { intro } from './intro'
import { type Topic, topicLabel, projectTopic } from './topics'
import { teamLabel } from './team'
import FittedImage from './FittedImage'
import Gallery from './Gallery'
import { Announcements } from './Community'
import NoticeBell from './NoticeBell'
import Login from './Login'
import ProjectDetails, { type Details } from './ProjectDetails'
import Link from 'next/link'
import { shuffleBanner, reconcileBanner } from './banner'
import { useCallback, useEffect, useState } from 'react'
import {
  Users,
  Globe,
  Pencil,
  Link2,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Heart,
  MessageCircle,
  Search,
  X,
} from 'lucide-react'

import Discussion, { type Comment, type Category } from './Discussion'
type Item = {
  project: {
    id: number
    title: string
    stage: number
    team: number
    team_name: string | null
    description: string
    cover: string
    gallery?: string[]
    link: string | null
    details: Details | null
  }
  likes: number
  liked: boolean
  comments: Comment[]
}
function ProjectTeam({ project }: { project: Item['project'] }) {
  return (
    <span className="project-team">
      <Users aria-hidden />
      <strong>{teamLabel(project)}</strong>
    </span>
  )
}
function ProjectTitle({ title }: { title: string }) {
  // Approximate the title width in em so Latin names and Korean names scale differently.
  let units = 0
  for (const char of title.trim()) {
    units += /[ ilI1.,'|]/.test(char)
      ? 0.3
      : /[MW@]/.test(char)
        ? 0.9
        : /[ -~]/.test(char)
          ? 0.56
          : 1
  }
  return (
    <span
      className="project-name"
      title={title}
      style={{ fontSize: `clamp(var(--title-min), ${150 / Math.max(1, units)}cqi, 1em)` }}
    >
      {title}
    </span>
  )
}

function Cover({ item }: { item: Item }) {
  const { cover, title } = item.project
  return <FittedImage className="cover" src={cover} label={title} />
}
const posts = (i: Item) => i.comments.filter((c) => !c.parent)
export default function Archive({ projectId = 0 }: { projectId?: number }) {
  const [topics, setTopics] = useState<Topic[]>([])
  const [banner, setBanner] = useState<number[]>([])
  const [items, set] = useState<Item[]>([]),
    [editableId, setEditableId] = useState(0),
    [manage, setManage] = useState(false),
    [role, setRole] = useState(''),
    [track, setTrack] = useState(''),
    [name, identify] = useState(''),
    [query, search] = useState(''),
    [stage, filter] = useState(0),
    [sort, order] = useState('최신순')
  const selectedTopic = topics.find((t) => t.id === stage)
  const [id, open] = useState(0),
    [drafts, setDrafts] = useState<Record<number, string>>({}),
    [parent, reply] = useState(0),
    [pending, ask] = useState<null | { pid: number; like: boolean }>(null)
  const [error, warn] = useState(''),
    [busy, lock] = useState(false),
    [ready, loaded] = useState(false)
  const [category, setCategory] = useState<Category>('question')
  const draftKey = parent || { question: 0, cheer: -1, suggestion: -2 }[category]
  const body = drafts[draftKey] ?? ''
  function write(value: string) {
    setDrafts((old) => ({ ...old, [draftKey]: value }))
  }
  const load = useCallback(
    async (signal?: AbortSignal, includeBanner = true) => {
      const r = await fetch('/api/archive', { cache: 'no-store', signal })
      if (!r.ok) throw Error()
      const data = await r.json()
      if (includeBanner) {
        const shuffled = shuffleBanner(data.items.map((item: Item) => item.project.id))
        setBanner((previous) => reconcileBanner(previous, shuffled))
      }
      setTopics(data.topics)
      set(data.items)
      identify(data.name)
      setManage(['admin', 'own', 'root'].includes(data.permission))
      setRole(data.role || '')
      setTrack(data.track || '')
      loaded(true)
      if (!projectId) return
      const fullAccess = ['admin', 'root'].includes(data.permission)
      setEditableId(fullAccess ? projectId : 0)
      if (data.permission === 'own') {
        try {
          const response = await fetch('/api/me', { cache: 'no-store', signal })
          if (!response.ok) return
          const account = await response.json()
          if (!signal?.aborted && account.projects.some((p: { id: number }) => p.id === projectId))
            setEditableId(projectId)
        } catch {
          // Keep the public page usable when personal activity is unavailable.
        }
      }
    },
    [projectId],
  )
  useEffect(() => {
    const controller = new AbortController()
    async function start() {
      try {
        await load(controller.signal, !projectId)
      } catch {
        if (!controller.signal.aborted) warn('작품을 불러오지 못했어요. 새로고침해 주세요.')
      }
    }
    void start()
    return () => controller.abort()
  }, [projectId, load])
  function close() {
    open(0)
    ask(null)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (pending) ask(null)
      else if (id) close()
      else reply(0)
    }
    window.addEventListener('keydown', key)
    document.body.style.overflow = id || pending ? 'hidden' : ''
    return () => window.removeEventListener('keydown', key)
  }, [id, pending])
  async function act(pid: number, like: boolean) {
    if (!name && !like) return ask({ pid, like })
    lock(true)
    warn('')
    try {
      const r = await fetch('/api/participate/' + pid, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ like, ...(like ? {} : { body, parent, category }) }),
      })
      if (r.status === 429) {
        warn(
          '반복 요청이 감지됐어요. ' +
            (r.headers.get('Retry-After') || '60') +
            '초 후 다시 시도해 주세요.',
        )
        return
      }
      if (r.status === 401) {
        identify('')
        ask({ pid, like })
        return
      }
      if (!r.ok) throw Error()
      ask(null)
      if (!like) {
        write('')
        reply(0)
      }
      await load()
    } catch {
      warn('처리하지 못했어요. 연결을 확인해 주세요.')
    } finally {
      lock(false)
    }
  }
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (ready && projectId && location.hash === '#questions')
      document.getElementById('questions')?.scrollIntoView()
  }, [ready, projectId])
  const current = items.find((i) => i.project.id === projectId)
  const visible = items.filter(
    ({ project: p }) =>
      (!stage || p.stage === stage) &&
      (
        p.title +
        ' ' +
        p.description +
        ' ' +
        (p.details?.overview ?? '') +
        ' ' +
        teamLabel(p) +
        ' ' +
        projectTopic(topics, p.stage)
      )
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  if (sort === '인기순') visible.sort((a, b) => b.likes - a.likes)
  function like(i: Item, detail = false) {
    return (
      <button
        disabled={busy}
        className={i.liked ? 'red' : ''}
        aria-label={detail ? `좋아요 ${i.likes}개` : '좋아요'}
        aria-pressed={i.liked}
        onClick={() => act(i.project.id, true)}
      >
        <Heart fill={i.liked ? 'currentColor' : 'none'} />{' '}
        {detail ? (
          <>
            좋아요 <span>{i.likes.toLocaleString('ko-KR')}</span>
          </>
        ) : (
          i.likes
        )}
      </button>
    )
  }
  const [slide, move] = useState(0)
  const featured = items.find((item) => item.project.id === banner[slide % banner.length])
  const show = featured
  return (
    <main>
      <header className="topbar">
        <Link className="logo" href="/">
          AX³ <span>PROJECT ARCHIVE</span>
        </Link>
        {projectId ? (
          <Link className="ml-auto" href="/">
            ← 전체 프로젝트
          </Link>
        ) : (
          <label>
            <input
              type="search"
              aria-label="검색"
              placeholder="프로젝트명, 소개, 팀명 검색"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <Search />
          </label>
        )}
        <SupportLink />
        <button className="about" onClick={() => open(-1)}>
          소개
        </button>
        {name ? (
          <>
            <NoticeBell />
            {manage && (
              <Link href="/admin" className="profile-link">
                관리
              </Link>
            )}
            <Link className="profile-link" href="/me">
              내 활동
            </Link>
            <button
              className="account"
              onClick={async () => {
                const result = await fetch('/api/auth/logout', { method: 'POST' })
                if (result.ok) window.location.reload()
                else warn('로그아웃에 실패했어요.')
              }}
            >
              <span>{name}</span> 로그아웃
            </button>
          </>
        ) : (
          <Link className="account" href="/login">
            로그인
          </Link>
        )}
      </header>
      {!projectId ? (
        <>
          <Announcements />
          {show && (
            <section className="spot">
              <div className="copy">
                <div className="spot-text">
                  {items
                    .filter((item) => banner.includes(item.project.id))
                    .map(({ project }) => (
                      <div key={project.id} aria-hidden={project.id !== featured.project.id}>
                        <small>
                          IN FOCUS　/　{projectTopic(topics, project.stage)}
                          {!project.link ? ' · 예시' : ''}
                        </small>
                        <h1>
                          <ProjectTitle title={project.title} />
                        </h1>
                        <ProjectTeam project={project} />
                        <p>{intro(project).summary}</p>
                      </div>
                    ))}
                </div>
                <Link className="discover" href={'/projects/' + featured.project.id}>
                  작품 살펴보기 <ArrowUpRight />
                </Link>
                {banner.length > 1 && (
                  <div className="pager">
                    <button
                      aria-label="이전 작품"
                      onClick={() => move((slide + banner.length - 1) % banner.length)}
                    >
                      <ArrowLeft />
                    </button>
                    {String((slide % banner.length) + 1).padStart(2, '0')} /{' '}
                    {String(banner.length).padStart(2, '0')}
                    <button
                      aria-label="다음 작품"
                      onClick={() => move((slide + 1) % banner.length)}
                    >
                      <ArrowRight />
                    </button>
                  </div>
                )}
              </div>
              <Link className="poster" href={'/projects/' + featured.project.id}>
                <Cover item={featured} />
              </Link>
            </section>
          )}
          <div id="list" className="sectionTitle">
            <h2>
              {query
                ? '검색 결과'
                : stage
                  ? '프로젝트'
                  : sort === '인기순'
                    ? '인기 프로젝트'
                    : '전체 프로젝트'}{' '}
              <span aria-live="polite" aria-atomic="true">
                ({visible.length}
                <span className="sr-only">개 프로젝트</span>)
              </span>
            </h2>
            <select aria-label="정렬" value={sort} onChange={(e) => order(e.target.value)}>
              <option>최신순</option>
              <option>인기순</option>
            </select>
          </div>
          <nav className="topic-tabs" aria-label="프로젝트 주제">
            <button aria-pressed={stage === 0} onClick={() => filter(0)}>
              전체
            </button>
            {topics.map((t) => (
              <button
                key={t.id}
                aria-pressed={stage === t.id}
                title={topicLabel(t)}
                onClick={() => filter(t.id)}
              >
                {t.number === null ? (
                  <>
                    <span>특별</span>
                    {t.title}
                  </>
                ) : (
                  t.number + '차'
                )}
              </button>
            ))}
          </nav>
          <div className="project-results">
            {selectedTopic && (
              <div className="topic-intro">
                <strong>{topicLabel(selectedTopic)}</strong>
                <p>{selectedTopic.description}</p>
              </div>
            )}
            <section className="gallery">
              {visible.map((i) => {
                const p = i.project
                return (
                  <article key={p.id}>
                    <Link className="project" href={'/projects/' + p.id}>
                      <Cover item={i} />
                      <span className="badge">{projectTopic(topics, p.stage)}</span>
                      <span className="title">
                        <ProjectTitle title={p.title} />
                      </span>
                      <ProjectTeam project={p} />
                      <span className="summary">{intro(p).summary}</span>
                    </Link>
                    <div className="stats">
                      {!p.link && <b>예시 프로젝트</b>}
                      {like(i)}
                      <Link
                        aria-label="응원, 질문, 제안 보기"
                        href={'/projects/' + p.id + '#questions'}
                      >
                        <MessageCircle />
                        {posts(i).length}
                      </Link>
                    </div>
                  </article>
                )
              })}
            </section>
            {!visible.length && (
              <p>
                {ready
                  ? stage && !query
                    ? '아직 공개된 프로젝트가 없어요.'
                    : '검색 결과가 없어요.'
                  : '작품을 불러오는 중…'}
              </p>
            )}
          </div>
        </>
      ) : !ready ? (
        <p>작품을 불러오는 중…</p>
      ) : !current ? (
        <section className="py-16">
          <h2>공개된 작품을 찾을 수 없어요.</h2>
          <Link href="/">목록으로 돌아가기 →</Link>
        </section>
      ) : (
        <>
          <section className="detail">
            <Gallery key={current.project.id} images={current.project.gallery ?? []}>
              <Cover item={current} />
            </Gallery>
            <div className="info">
              <div className="detail-heading">
                <small>AX³　 /　 {projectTopic(topics, current.project.stage)}</small>
                {editableId === current.project.id && (
                  <Link className="edit-project" href={`/admin?edit=${current.project.id}`}>
                    <Pencil size={14} aria-hidden /> 프로젝트 수정
                  </Link>
                )}
              </div>
              <h1>
                <ProjectTitle title={current.project.title} />
              </h1>
              <ProjectTeam project={current.project} />
              <p>{intro(current.project).summary}</p>
              {current.project.link ? (
                <a
                  className="visit"
                  href={current.project.link}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Globe aria-hidden />
                  <span>팀 사이트 방문하기</span>
                  <ArrowUpRight aria-hidden />
                  <span className="sr-only">새 탭에서 열기</span>
                </a>
              ) : (
                <div className="site-empty">
                  <Globe aria-hidden />팀 사이트 주소 미등록
                </div>
              )}
              <div className="actions">
                {like(current, true)}
                <button
                  className="share"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(location.origin + location.pathname)
                      setNotice('링크를 복사했어요')
                    } catch {
                      setNotice('주소창에서 링크를 복사해 주세요')
                    }
                  }}
                >
                  <Link2 size={17} aria-hidden />
                  {notice || '상세페이지 링크 복사'}
                </button>
              </div>
            </div>
          </section>

          <ProjectDetails
            project={current.project}
            projects={items.map((i) => i.project)}
            topics={topics}
          />
          <Discussion
            project={current.project.id}
            reload={() => load()}
            category={category}
            setCategory={setCategory}
            comments={current.comments}
            role={role}
            name={name ? [track, name].filter(Boolean).join(' · ') : ''}
            busy={busy}
            parent={parent}
            reply={reply}
            body={body}
            write={write}
            submit={() => act(projectId, false)}
          />
        </>
      )}
      <footer className="flex-wrap gap-3">
        AX AGENTIC AI　/　03 <Link href="/terms">이용약관</Link>
        <Link href="/privacy">개인정보 처리방침</Link> <a href="/admin">프로젝트 등록 ↗</a>
      </footer>
      {error && (
        <button className="error" onClick={() => warn('')}>
          {error} ×
        </button>
      )}
      {(id !== 0 || pending) && (
        <div className="shade" onClick={() => (pending ? ask(null) : close())}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close"
              aria-label="닫기"
              onClick={() => (pending ? ask(null) : close())}
            >
              <X />
            </button>
            {pending ? (
              <Login
                done={async () => {
                  ask(null)
                  await load()
                  warn('로그인했어요. 참여하려면 다시 눌러 주세요.')
                }}
              />
            ) : (
              <>
                <h2>AX³ Project Archive</h2>
                <p>
                  AX Agentic AI 3기 수강생들이 정규 과정과 특별 프로젝트에서 만든 프로젝트를
                  모았어요. 작품을 열어 서비스를 살펴보고 궁금한 점을 남겨 주세요.
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
