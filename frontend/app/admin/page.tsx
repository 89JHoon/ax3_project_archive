'use client'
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
    link: string
    published: boolean
    details: Details | null
  }
  names: string[]
}
export default function Admin() {
  const [key, change] = useState(''),
    [items, set] = useState<RecordItem[] | null>(null),
    [message, notify] = useState(''),
    [id, edit] = useState(0)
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
  async function request(data?: FormData) {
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
      if (data) {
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
        if (!r.ok) throw Error('관리 키와 입력한 주소를 확인해 주세요.')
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
      edit(0)
      notify(data ? '저장했어요.' : '')
    } catch (e) {
      notify(String(e))
    }
  }
  return (
    <main className="max-w-3xl!">
      <header className="flex gap-6 items-center">
        <Link className="logo" href="/">
          AX³
        </Link>
        프로젝트 관리
      </header>
      <section className="modal mt-6 w-full! max-h-none!">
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
            {items.map(({ project: q, names }) => (
              <div key={q.id} className="thread">
                <button onClick={() => edit(q.id)}>
                  {q.stage}차 · {q.title} · {q.published ? '공개' : '비공개'} · 수정
                </button>
                <p>
                  좋아요 {names.length}명 {names.join(', ')}
                </p>
              </div>
            ))}
            {!token && (
              <label>
                세션 갱신을 위한 관리 키
                <input type="password" value={key} onChange={(e) => change(e.target.value)} />
              </label>
            )}
            <button onClick={() => edit(0)}>＋ 새 프로젝트</button>
            <form
              key={id + '-' + items.length}
              className="mt-6"
              onSubmit={(e) => {
                e.preventDefault()
                request(new FormData(e.currentTarget))
              }}
            >
              <h2>{p ? '프로젝트 수정' : '프로젝트 등록'}</h2>
              <label>
                작품명
                <input name="title" required defaultValue={p?.title} />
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
                  <input type="number" name="team" required min="1" defaultValue={p?.team || 1} />
                </label>
              </div>
              <label>
                소개
                <textarea name="description" required defaultValue={p?.description} />
              </label>
              <label>
                배포 주소
                <input type="url" name="link" required defaultValue={p?.link} />
              </label>
              <label>
                대표 이미지 주소
                <input
                  type="url"
                  name="cover"
                  required
                  defaultValue={p?.cover?.startsWith('http') ? p.cover : ''}
                />
              </label>
              <p>
                각 항목은 한 줄에 하나씩 입력해 주세요. 팀원은 공개에 동의한 이름만 등록해 주세요.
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
                방문자에게 공개해도 되는 링크만 입력하세요. 페이지 열람 권한은 노션에서 관리해요.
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
              <button className="solid ml-6">저장</button>
            </form>
          </>
        )}
        <p role="status">{message}</p>
      </section>
    </main>
  )
}
