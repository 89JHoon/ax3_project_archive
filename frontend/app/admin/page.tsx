'use client'
import { Plus, Pencil, Trash2, RotateCcw, ArrowLeft } from 'lucide-react'
import './admin.css'
import Link from 'next/link'
import { useState } from 'react'
import type { Details } from '../ProjectDetails'
function readDetails(data: FormData) {
  const lines = (key: string) =>
    String(data.get(key) ?? '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
  const details = {
    notion: String(data.get('notion') ?? '').trim() || null,
    members: lines('members'),
    features: lines('features'),
    stack: lines('stack'),
    github: String(data.get('github') ?? '').trim() || null,
  }
  for (const key of Object.keys(details)) data.delete(key)
  return details
}
type RecordItem = {
  project: {
    id: number
    title: string
    stage: number
    team: number
    description: string
    cover: string
    link: string | null
    deleted: boolean
    published: boolean
    details: Details | null
  }
  names: string[]
}
export default function Admin() {
  const [key, change] = useState(''),
    [items, set] = useState<RecordItem[] | null>(null),
    [message, notify] = useState(''),
    [id, edit] = useState(-1)
  const [busy, lock] = useState(false)
  const [tab, switchTab] = useState('프로젝트')
  const [query, search] = useState('')
  const [stage, filter] = useState('')
  const trash = tab === '휴지통'
  const rows = (items ?? []).filter(
    ({ project: q }) =>
      q.deleted === trash &&
      (!stage || q.stage === Number(stage)) &&
      (q.title + ' ' + q.team + '팀').toLowerCase().includes(query.trim().toLowerCase()),
  )
  function openEditor(value: number) {
    edit(value)
    notify('')
    window.scrollTo(0, 0)
  }
  const [students, setStudents] = useState<{ name: string; track: string; role: string | null }[]>(
    [],
  )
  const [options, setOptions] = useState<{ track: string[]; role: string[] }>({
    track: [],
    role: [],
  })
  const [feedback, report] = useState('')
  const [token, authorize] = useState('')
  const p = items?.find((i) => i.project.id === id)?.project
  async function request(data?: FormData, target?: RecordItem['project']) {
    if (busy) return
    if (
      target &&
      !target.deleted &&
      !window.confirm(
        '「' +
          target.title +
          '」 프로젝트를 휴지통으로 옮길까요? 공개 목록에서 사라지고 댓글과 좋아요는 보관돼요.',
      )
    )
      return
    lock(true)
    notify('')
    try {
      let access = token
      if (!access) {
        const auth = await fetch('/api/admin/token', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + key },
        })
        if (!auth.ok) throw Error('관리 키를 확인해 주세요.')
        access = (await auth.json()).access_token
      }
      const headers = { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' }
      function checkAuth(response: Response) {
        if (response.status === 403) {
          authorize('')
          throw Error('관리 세션이 만료됐어요. 관리 키를 다시 입력해 주세요.')
        }
      }
      if (target) {
        const result = await fetch(
          '/api/manage/' + target.id + (target.deleted ? '/restore' : ''),
          { headers, method: target.deleted ? 'POST' : 'DELETE' },
        )
        checkAuth(result)
        if (!result.ok) throw Error('프로젝트 상태를 변경하지 못했어요. 목록을 새로고침해 주세요.')
        set(
          (old) =>
            old?.map((row) =>
              row.project.id === target.id
                ? {
                    ...row,
                    project: { ...row.project, deleted: !target.deleted, published: false },
                  }
                : row,
            ) ?? null,
        )
        notify(
          target.deleted
            ? '비공개로 복원했어요. 프로젝트 목록에서 수정할 수 있어요.'
            : '휴지통으로 옮겼어요.',
        )
        return
      }
      if (data) {
        for (const field of ['link', 'cover']) if (!data.get(field)) data.delete(field)
        const details = readDetails(data)
        const r = await fetch('/api/manage?pid=' + id, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...Object.fromEntries(data),
            details,
            published: data.has('published'),
          }),
        })
        checkAuth(r)
        if (r.status === 422) {
          const detail = (await r.json()).detail
          const field = detail?.[0]?.loc?.at(-1)
          throw Error(
            field === 'github'
              ? 'GitHub 저장소 주소를 확인해 주세요.'
              : field === 'notion'
                ? '노션 페이지의 HTTPS 주소를 확인해 주세요.'
                : '필수 항목과 입력한 주소를 확인해 주세요.',
          )
        }
        if (!r.ok) throw Error('저장할 수 없어요. 프로젝트 상태를 확인해 주세요.')
        edit(-1)
        search('')
        filter('')
        window.scrollTo(0, 0)
        const updated = await fetch('/api/manage', { headers, cache: 'no-store' })
        if (!updated.ok) throw Error('저장했지만 목록을 불러오지 못했어요. 새로고침해 주세요.')
        set(await updated.json())
        authorize(access)
        change('')
        notify(id ? '수정했어요.' : '등록했어요.')
        return
      }
      const r = await fetch('/api/manage', { headers, cache: 'no-store' })
      checkAuth(r)
      if (!r.ok) throw Error('서버의 ADMIN_KEY 설정과 관리 키를 확인해 주세요.')
      const list = await fetch('/api/manage/students', { headers, cache: 'no-store' })
      checkAuth(list)
      if (!list.ok) throw Error('회원 정보를 불러오지 못했어요.')
      const form = await fetch('/api/auth/profile', { cache: 'no-store' })
      if (!form.ok) throw Error('항목을 불러오지 못했어요.')
      setOptions((await form.json()).options)
      setStudents(await list.json())
      set(await r.json())
      change('')
      authorize(access)
      edit(-1)
    } catch (e) {
      notify(e instanceof Error ? e.message : '연결을 확인해 주세요.')
    } finally {
      lock(false)
    }
  }
  return (
    <main className="admin-page">
      <header className="flex gap-6 items-center">
        <Link className="logo" href="/">
          AX³
        </Link>
        <strong>관리자</strong>
        <Link className="ml-auto text-sm" href="/">
          아카이브 보기 ↗
        </Link>
      </header>
      <section
        className={'modal mt-6 max-h-none! admin-panel ' + (items ? 'w-full!' : 'admin-login')}
      >
        {!items && (
          <>
            <h1>관리자 로그인</h1>
            <p>프로젝트와 회원 정보를 관리하려면 관리 키를 입력하세요.</p>
          </>
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        <fieldset disabled={busy} className="min-w-0">
          {!items ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                request()
              }}
            >
              <label>
                관리 키<input type="password" required onChange={(e) => change(e.target.value)} />
              </label>
              <button className="solid">열기</button>
            </form>
          ) : (
            <>
              {id < 0 && (
                <nav>
                  {['프로젝트', '휴지통', '회원 · 설정'].map((t) => (
                    <button
                      key={t}
                      aria-pressed={tab === t}
                      onClick={() => {
                        switchTab(t)
                        notify('')
                        search('')
                        filter('')
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </nav>
              )}
              {tab === '회원 · 설정' && (
                <>
                  <section className="option-manager">
                    <h2>프로필 항목 관리</h2>
                    <p>구분은 소속을 표시하며 관리자 권한과 별개예요.</p>
                    {(['track', 'role'] as const).map((kind) => {
                      const title = kind === 'track' ? '교육 트랙' : '구분'
                      return (
                        <form
                          key={kind}
                          onSubmit={async (e) => {
                            e.preventDefault()
                            const form = e.currentTarget
                            const label = String(new FormData(form).get('label')).trim()
                            if (!label) return
                            try {
                              const result = await fetch('/api/manage/options', {
                                method: 'POST',
                                headers: {
                                  Authorization: 'Bearer ' + token,
                                  'Content-Type': 'application/json',
                                },
                                body: JSON.stringify({ kind, label }),
                              })
                              if (result.status === 403) {
                                authorize('')
                                set(null)
                                notify('관리 키를 다시 입력해 주세요.')
                                return
                              }
                              if (result.status === 409) {
                                report('이미 등록된 항목이에요.')
                                return
                              }
                              if (!result.ok) throw Error()
                              setOptions(await result.json())
                              form.reset()
                              report(title + '에 ' + label + ' 항목을 추가했어요.')
                            } catch {
                              report('저장하지 못했어요. 연결을 확인해 주세요.')
                            }
                          }}
                        >
                          <strong>{title}</strong>
                          <div className="tech">
                            {options[kind].map((label) => (
                              <span key={label}>{label}</span>
                            ))}
                          </div>
                          <div className="flex items-center gap-3">
                            <input
                              required
                              maxLength={80}
                              name="label"
                              aria-label={'새 ' + title}
                              placeholder={'새 ' + title + ' 입력'}
                            />
                            <button className="solid shrink-0">추가</button>
                          </div>
                        </form>
                      )
                    })}
                    <p role="status">{feedback}</p>
                  </section>
                  <details className="mb-6">
                    <summary>등록 회원 {students.length}명</summary>
                    {students.map((student, i) => (
                      <p key={i}>
                        {student.track} · {student.role || '구분 미선택'} · {student.name}
                      </p>
                    ))}
                  </details>
                </>
              )}
              {tab !== '회원 · 설정' && id < 0 && (
                <>
                  <div className="admin-line">
                    <h1>
                      {tab} <small>{rows.length}</small>
                    </h1>
                    {!trash && (
                      <button className="solid" onClick={() => openEditor(0)}>
                        <Plus />
                        프로젝트 등록
                      </button>
                    )}
                  </div>
                  {trash && (
                    <p>복원하면 비공개 상태로 돌아와요. 댓글과 좋아요는 그대로 유지돼요.</p>
                  )}
                  <div className="admin-line">
                    <input
                      type="search"
                      aria-label="프로젝트 검색"
                      placeholder="프로젝트명 또는 팀 검색"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <select
                      aria-label="차수"
                      value={stage}
                      onChange={(e) => filter(e.target.value)}
                    >
                      <option value="">전체 차수</option>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n}차
                        </option>
                      ))}
                    </select>
                  </div>
                  {!rows.length && (
                    <p className="py-12 text-center">
                      {query || stage
                        ? '검색 결과가 없어요.'
                        : trash
                          ? '휴지통이 비어 있어요.'
                          : '첫 프로젝트를 등록해 보세요.'}
                    </p>
                  )}
                  {rows.map(({ project: q, names }) => (
                    <article key={q.id} className="admin-line project-row">
                      <div className="min-w-0 mr-auto">
                        <p>
                          {q.stage}차 · {q.team}팀{' '}
                          {!trash && (
                            <span data-public={q.published}>{q.published ? '공개' : '비공개'}</span>
                          )}
                        </p>
                        <strong>{q.title}</strong>
                        {names.length > 0 && (
                          <details>
                            <summary>좋아요 {names.length}명</summary>
                            {names.join(', ')}
                          </details>
                        )}
                      </div>
                      {trash ? (
                        <button onClick={() => request(undefined, q)}>
                          <RotateCcw />
                          복원
                        </button>
                      ) : (
                        <>
                          <button onClick={() => openEditor(q.id)}>
                            <Pencil />
                            수정
                          </button>
                          <button className="danger" onClick={() => request(undefined, q)}>
                            <Trash2 />
                            삭제
                          </button>
                        </>
                      )}
                    </article>
                  ))}
                </>
              )}
              {!token && (
                <label>
                  세션 갱신을 위한 관리 키
                  <input type="password" value={key} onChange={(e) => change(e.target.value)} />
                </label>
              )}
              {id >= 0 && (
                <>
                  <button onClick={() => openEditor(-1)}>
                    <ArrowLeft /> 목록으로
                  </button>
                  <form
                    key={id + '-' + items.length}
                    className="mt-6 admin-editor"
                    onSubmit={(e) => {
                      e.preventDefault()
                      request(new FormData(e.currentTarget))
                    }}
                  >
                    <h2>{p ? '프로젝트 수정' : '프로젝트 등록'}</h2>
                    <label>
                      작품명
                      <input name="title" maxLength={80} required defaultValue={p?.title} />
                    </label>
                    <div className="flex gap-4">
                      <label>
                        차수
                        <input
                          type="number"
                          name="stage"
                          required
                          min="1"
                          max="5"
                          defaultValue={p?.stage || 1}
                        />
                      </label>
                      <label>
                        팀 번호
                        <input
                          type="number"
                          name="team"
                          required
                          min="1"
                          defaultValue={p?.team || 1}
                        />
                      </label>
                    </div>
                    <label>
                      소개
                      <textarea name="description" required defaultValue={p?.description} />
                    </label>
                    <label>
                      배포 주소
                      <input
                        type="url"
                        name="link"
                        required={!p || !!p.link}
                        defaultValue={p?.link ?? ''}
                        placeholder={p && !p.link ? '비워 두면 기존 예시 유지' : 'https://'}
                      />
                    </label>
                    <label>
                      대표 이미지 주소
                      <input
                        type="url"
                        name="cover"
                        required={!p || p.cover.startsWith('http')}
                        placeholder={
                          p && !p.cover.startsWith('http')
                            ? '비워 두면 기존 이미지 유지'
                            : 'https://'
                        }
                        defaultValue={p?.cover?.startsWith('http') ? p.cover : ''}
                      />
                    </label>
                    <p>
                      각 항목은 한 줄에 하나씩 입력해 주세요. 팀원은 공개에 동의한 이름만 등록해
                      주세요.
                    </p>
                    <label>
                      팀원 소개
                      <textarea
                        name="members"
                        placeholder="이름 | 역할 | 담당 기능"
                        defaultValue={p?.details?.members.join('\n')}
                      />
                    </label>
                    <label>
                      기술 스택
                      <textarea name="stack" defaultValue={p?.details?.stack.join('\n')} />
                    </label>
                    <label>
                      주요 기능
                      <textarea name="features" defaultValue={p?.details?.features.join('\n')} />
                    </label>
                    <label>
                      GitHub 저장소
                      <input
                        name="github"
                        type="url"
                        placeholder="https://github.com/owner/repository"
                        defaultValue={p?.details?.github ?? ''}
                      />
                    </label>
                    <label>
                      팀 노션 페이지
                      <input
                        name="notion"
                        type="url"
                        placeholder="https://www.notion.so/..."
                        defaultValue={p?.details?.notion ?? ''}
                      />
                    </label>
                    <p>
                      방문자에게 공개해도 되는 링크만 입력하세요. 페이지 열람 권한은 노션에서
                      관리해요.
                    </p>
                    <label>
                      <input
                        className="w-auto! mr-2!"
                        type="checkbox"
                        name="published"
                        defaultChecked={p?.published ?? true}
                      />
                      공개
                    </label>
                    {message && <p className="notice">{message}</p>}
                    <div className="flex justify-end gap-5">
                      <button type="button" onClick={() => openEditor(-1)}>
                        취소
                      </button>
                      <button className="solid">
                        {busy ? '저장 중…' : p ? '수정 저장' : '프로젝트 등록'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </>
          )}
        </fieldset>
      </section>
    </main>
  )
}
