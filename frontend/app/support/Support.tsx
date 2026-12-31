'use client'
import { useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Mail, LockKeyhole, MessageSquarePlus, Inbox } from 'lucide-react'
import './support.css'

const categories = ['로그인·회원가입', '권한 요청', '프로젝트', '오류 신고', '기능 제안', '기타']
const statuses = ['접수', '확인 중', '답변 완료', '처리 종료']
type Ticket = {
  id: string
  title: string
  updated: number
  status: string
  category: string
  unread: boolean
}
type Thread = Ticket & {
  name: string
  track: string
  email: string
  image: boolean
  posts: { staff: boolean; body: string; created: number }[]
}
type Home = {
  remaining?: number
  member: boolean
  name: string
  track: string
  root: boolean
  email: string
  mail: boolean
  items: Ticket[]
}
function when(t: number) {
  return new Date(t * 1000).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
}
async function api(path: string, data?: object, method?: string) {
  const r = await fetch('/api/support' + path, {
    method: method ?? (data ? 'POST' : 'GET'),
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  })
  if (r.status === 204) return
  const result = await r.json()
  if (!r.ok)
    throw Error(typeof result.detail === 'string' ? result.detail : '입력한 내용을 확인해 주세요.')
  return result
}
async function encode(file: File) {
  if (!file.size) return
  if (file.size > 3145728 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw Error('3MB 이하 JPG, PNG, WebP 사진을 선택해 주세요.')
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(Error('사진을 읽지 못했어요.'))
    reader.readAsDataURL(file)
  })
}
export default function SupportPage({ contact }: { contact?: string }) {
  return (
    <Suspense>
      <Route contact={contact} />
    </Suspense>
  )
}
function Route({ contact }: { contact?: string }) {
  const inbox = useSearchParams().get('inbox') === '1'
  return <Support contact={contact} key={String(inbox)} inbox={inbox} />
}
function Support({ inbox, contact }: { inbox: boolean; contact?: string }) {
  const [home, setHome] = useState<Home>()

  const [thread, setThread] = useState<Thread>()
  const [writing, write] = useState(false)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, lock] = useState(false)
  const [error, warn] = useState('')
  const [notice, tell] = useState('')
  const [filter, choose] = useState('')
  const suffix = inbox ? '?inbox=1' : ''
  const refresh = useCallback(async (staff: boolean) => {
    const result: Home = await api(staff ? '?inbox=1' : '')
    setHome(result)
  }, [])
  async function act(fn: () => Promise<void>) {
    if (busy) return
    lock(true)
    warn('')
    tell('')
    try {
      await fn()
    } catch (e) {
      warn(e instanceof Error ? e.message : '연결을 확인해 주세요.')
    } finally {
      lock(false)
    }
  }
  useEffect(() => {
    const controller = new AbortController()
    const load = () => {
      if (document.hidden) return
      api(inbox ? '?inbox=1' : '')
        .then((result) => {
          if (controller.signal.aborted) return
          setHome(result)
          if (!result.member && !result.email) {
            setThread(undefined)
            write(false)
          }
        })
        .catch(() => {
          if (controller.signal.aborted) return
          setHome(undefined)
          setThread(undefined)
          warn(inbox ? '최고 관리자 계정으로 로그인해 주세요.' : '문의함을 불러오지 못했어요.')
        })
    }
    load()
    document.addEventListener('visibilitychange', load)
    return () => {
      controller.abort()
      document.removeEventListener('visibilitychange', load)
    }
  }, [inbox])
  useEffect(() => {
    if (!home?.remaining) return
    const timer = setTimeout(() => window.location.reload(), home.remaining * 1000 + 1000)
    return () => clearTimeout(timer)
  }, [home?.remaining])
  useEffect(() => {
    if (!home || writing || thread || busy || (!home.member && !home.email)) return
    const timer = setInterval(() => {
      if (!document.hidden) void refresh(inbox).catch(() => {})
    }, 30000)
    return () => clearInterval(timer)
  }, [home, writing, thread, busy, refresh, inbox])
  const guest = home && !home.member && !home.email
  const items = home?.items.filter((t) => !filter || t.status === filter) ?? []
  async function open(id: string) {
    const detail = await api('/' + id + '/open' + suffix, {})
    setThread(detail)
    write(false)
    setHome((h) => h && { ...h, items: [detail, ...h.items.filter((t) => t.id !== id)] })
    window.scrollTo(0, 0)
  }
  const header = (
    <header>
      <Link href="/" className="logo">
        AX³
      </Link>
      <Link href="/">전체 프로젝트 ↗</Link>
    </header>
  )
  return (
    <main className="support-page">
      {header}
      <section className="support-intro">
        <small>AX³　 /　 SUPPORT</small>
        <h1>{inbox ? '문의 관리' : '1:1 문의'}</h1>
        <p>
          <LockKeyhole size={16} />
          문의 내용은 작성자와 최고 관리자만 볼 수 있어요.
        </p>
      </section>
      {home?.root && (
        <nav>
          <Link
            href="/support"

            aria-current={!inbox ? 'page' : undefined}
          >
            내 문의
          </Link>
          <Link
            href="/support?inbox=1"

            aria-current={inbox ? 'page' : undefined}
          >
            전체 문의
          </Link>
        </nav>
      )}
      {home && !home.mail && !guest && (
        <p className="help-note">
          이메일 알림을 준비 중이에요. 문의 답변은 이 페이지에서 확인해 주세요.
        </p>
      )}
      {guest && !home.mail && (
        <section className="support-panel">
          <h2>비회원 이메일 문의</h2>
          <p>
            로그인에 문제가 있다면 운영자에게 직접 이메일을 보내 주세요. 비밀번호와 인증번호는 적지
            마세요.
          </p>
          {contact ? (
            <a
              className="support-login"
              href={'mailto:' + contact + '?subject=' + encodeURIComponent('[AX³] 서비스 문의')}
            >
              이메일 보내기 · {contact} ↗
            </a>
          ) : (
            <Link href="/privacy">운영자 연락처 확인 →</Link>
          )}
          <Link className="support-login" href="/login">
            Google 계정으로 로그인하기 →
          </Link>
        </section>
      )}
      {guest && home.mail && (
        <section className="support-panel">
          <h2>비회원 이메일 인증</h2>
          <p>
            로그인 없이 문의를 남기거나 이전 비회원 문의를 확인할 수 있어요. 인증은 30분 동안
            유지돼요.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void act(async () => {
                await api('/code', { email })
                setSent(true)
                tell('인증번호를 보냈어요. 10분 안에 입력해 주세요.')
              })
            }}
          >
            <label>
              이메일
              <input
                type="email"
                required
                placeholder="name@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setSent(false)
                }}
              />
            </label>
            <label className="consent">
              <input required type="checkbox" />
              인증 메일 발송을 위해 이메일 주소를 Resend로 전송하는 데 동의합니다.
            </label>
            <button disabled={busy || !home.mail}>
              <Mail />
              {sent ? '인증번호 다시 보내기' : '인증번호 받기'}
            </button>
          </form>
          {sent && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const code = new FormData(e.currentTarget).get('code')
                void act(async () => {
                  await api('/verify', { code })
                  await refresh(false)
                })
              }}
            >
              <label>
                인증번호
                <input
                  name="code"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{6}"
                  placeholder="숫자 6자리"
                />
              </label>
              <button disabled={busy}>인증하고 문의함 열기</button>
            </form>
          )}
          <Link className="support-login" href="/login">
            Google 계정으로 로그인하기 →
          </Link>
        </section>
      )}
      {home && !guest && (
        <>
          {!home.member && (
            <div className="support-tools">
              {home.email}
              <button
                className="quiet"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    await api('/session', undefined, 'DELETE')
                    location.replace('/support')
                  })
                }
              >
                인증 종료
              </button>
            </div>
          )}
          {thread || writing ? (
            <button
              className="quiet"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  setThread(undefined)
                  write(false)
                  await refresh(inbox)
                })
              }
            >
              <ArrowLeft />
              문의 목록
            </button>
          ) : (
            <>
              <div className="support-tools">
                <h2>
                  <Inbox /> {inbox ? '전체 문의' : '내 문의'} {items.length}
                </h2>
                {inbox ? (
                  <select
                    aria-label="상태 필터"
                    value={filter}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">모든 상태</option>
                    {statuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => {
                      write(true)
                      tell('')
                      warn('')
                    }}
                  >
                    <MessageSquarePlus />새 문의 작성
                  </button>
                )}
              </div>
              {!items.length && (
                <div className="support-panel">
                  <p>
                    {inbox
                      ? '해당하는 문의가 없어요.'
                      : '아직 문의가 없어요. 로그인이나 프로젝트 관리에 어려움이 있다면 새 문의를 남겨 주세요.'}
                  </p>
                </div>
              )}
              {items.map((t) => (
                <button
                  key={t.id}
                  className="support-row"
                  disabled={busy}
                  onClick={() => void act(() => open(t.id))}
                >
                  <span>
                    {t.category} · {when(t.updated)}
                    <strong>
                      {t.unread && <em>NEW</em>}
                      {t.title}
                    </strong>
                  </span>
                  <b>{t.status}</b>
                </button>
              ))}
            </>
          )}
          {writing && (
            <form
              className="support-panel"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                const data = new FormData(form)
                void act(async () => {
                  const image = await encode(data.get('file') as File)
                  data.delete('file')
                  const ticket = await api('', {
                    ...Object.fromEntries(data),
                    image,
                    consent: data.has('consent'),
                  })
                  write(false)
                  tell('문의가 접수됐어요.')
                  await open(ticket.id)
                })
              }}
            >
              <h2>새 문의 작성</h2>
              <div className="support-pair">
                <label>
                  이름
                  <input
                    required
                    name="name"
                    maxLength={50}
                    defaultValue={home.name}
                    readOnly={home.member}
                  />
                </label>
                <label>
                  트랙
                  <input
                    name="track"
                    placeholder="선택"
                    maxLength={80}
                    defaultValue={home.track}
                    readOnly={home.member}
                  />
                </label>
              </div>
              {home.mail && (
                <label>
                  답변 알림 이메일
                  <input
                    name="email"
                    required
                    type="email"
                    maxLength={254}
                    defaultValue={home.email}
                    readOnly={!home.member}
                  />
                </label>
              )}
              <label>
                문의 유형
                <select name="category">
                  {categories.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                제목
                <input required name="title" maxLength={100} />
              </label>
              <label>
                내용
                <textarea
                  required
                  rows={6}
                  name="body"
                  maxLength={3000}
                  placeholder="오류가 발생한 화면과 상황을 알려 주세요. 비밀번호와 인증번호는 적지 마세요."
                />
              </label>
              <label>
                사진 첨부 (선택)
                <input name="file" type="file" accept="image/jpeg,image/png,image/webp" />
              </label>
              <p>개인정보를 가린 JPG·PNG·WebP 1장, 최대 3MB</p>
              <label className="consent">
                <input required type="checkbox" name="consent" />
                문의 처리 및 알림을 위해 이름·트랙{home.mail ? '·이메일' : ''}·문의 내용과 첨부
                사진을 마지막 활동 후 90일간 보관하는 데 동의합니다.{' '}
                <Link href="/privacy" target="_blank">
                  개인정보 처리방침 ↗
                </Link>
              </label>
              <button disabled={busy}>{busy ? '접수 중…' : '문의 보내기'}</button>
            </form>
          )}
          {thread && (
            <section className="support-panel">
              <small>
                {thread.category}　·　{thread.status}
              </small>
              <h2>{thread.title}</h2>
              <p>
                {thread.name} {thread.track} {thread.email && '· ' + thread.email}
              </p>
              {thread.posts.map((p, i) => (
                <article key={i} data-staff={p.staff}>
                  <strong>{p.staff ? '최고 관리자' : '문의자'}</strong>　{when(p.created)}
                  <p>{p.body}</p>
                  {i === 0 && thread.image && (
                    <a
                      href={'/api/support/' + thread.id + '/image' + suffix}
                      target="_blank"
                      rel="noopener"
                    >
                      첨부 사진 보기 ↗
                    </a>
                  )}
                </article>
              ))}
              {inbox || thread.status !== '처리 종료' ? (
                <form
                  key={thread.posts.length}
                  onSubmit={(e) => {
                    e.preventDefault()
                    const form = e.currentTarget
                    const data = new FormData(form)
                    void act(async () => {
                      await api('/' + thread.id + '/reply' + suffix, {
                        body: data.get('body'),
                        status: data.get('status') || undefined,
                      })
                      form.reset()
                      await open(thread.id)
                      tell('저장했어요.')
                    })
                  }}
                >
                  {inbox && (
                    <label>
                      처리 상태
                      <select name="status">
                        <option value="">답변 작성 시 답변 완료</option>
                        {statuses.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    {inbox ? '답변' : '추가 질문'}
                    <textarea rows={4} name="body" required={!inbox} maxLength={3000} />
                  </label>
                  <button disabled={busy}>{inbox ? '답변·상태 저장' : '추가 질문 보내기'}</button>
                </form>
              ) : (
                <p>종료된 문의예요. 추가 문의는 새로 작성해 주세요.</p>
              )}
            </section>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!home && (error ? <Link href="/login">로그인하기 →</Link> : <p>문의함을 불러오는 중…</p>)}
    </main>
  )
}
