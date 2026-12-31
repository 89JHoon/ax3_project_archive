'use client'
import SupportLink from '../SupportLink'
import { intro } from '../intro'
import ProfileFields from '../ProfileFields'
import { type Topic, projectTopic, topicLabel } from '../topics'
import { Announcements, Reports } from '../Community'
import TeamAccess from './TeamAccess'
import Dashboard from './Dashboard'
import Moderation from './Moderation'
import Image from 'next/image'
import { projectLinks } from '../ProjectLinks'
import TeamFields from './TeamFields'
import TeamEditor from './TeamEditor'
import FeatureImages from './FeatureImages'
import CoverField from './CoverField'
import TopicManager from './TopicManager'
import { teamLabel } from '../team'
import { Plus, Pencil, Trash2, RotateCcw, ArrowLeft, ArrowUpRight } from 'lucide-react'
import './admin.css'
import Link from 'next/link'
import { useEffect, useEffectEvent, useState } from 'react'
import type { Details } from '../ProjectDetails'
function readDetails(data: FormData) {
  const lines = (key: string) =>
    String(data.get(key) ?? '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
  const details = {
    overview: String(data.get('overview') ?? '').trim(),
    notion: String(data.get('notion') ?? '').trim() || null,
    members: JSON.parse(String(data.get('members') || '[]')),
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
    team_name: string | null
    description: string
    cover: string
    gallery?: string[]
    link: string | null
    shared: boolean
    deleted: boolean
    published: boolean
    details: Details | null
  }
  names: string[]
}
const labels = { member: '일반 회원', own: '본인 프로젝트 관리', admin: '전체 관리자' }
type Member = {
  can_self_approve?: boolean
  pending_role?: string | null
  suspended: boolean
  deleted_at: number | null
  name: string
  track: string
  role: string | null
  permission: keyof typeof labels | 'root'
  id: string
}
type Change = { previous: string; current: string; changed_at: number }

function NameHistory({ member, token }: { member: Member; token: string }) {
  const [changes, setChanges] = useState<Change[] | null>(null)
  const [error, setError] = useState(false)
  return (
    <details
      className="name-history"
      onToggle={async (e) => {
        if (!e.currentTarget.open) return
        setError(false)
        setChanges(null)
        try {
          const res = await fetch('/api/manage/students/' + member.id + '/name-history', {
            headers: managementHeaders(token),
            cache: 'no-store',
          })
          if (!res.ok) throw Error()
          setChanges(await res.json())
        } catch {
          setError(true)
        }
      }}
    >
      <summary aria-label={member.name + ' 이름 변경 이력'}>이름 변경 이력</summary>
      {error ? (
        <p role="alert">이력을 불러오지 못했어요. 다시 열어 주세요.</p>
      ) : !changes ? (
        <p role="status">불러오는 중…</p>
      ) : !changes.length ? (
        <p>변경 이력이 없어요.</p>
      ) : (
        <ol>
          {changes.map((change, i) => {
            const when = new Date(change.changed_at * 1000)
            return (
              <li key={i}>
                <time dateTime={when.toISOString()}>
                  {when.toLocaleString('ko-KR', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Seoul',
                  })}{' '}
                  KST
                </time>
                <span>
                  {change.previous} → {change.current}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </details>
  )
}

function ProjectTitleLink({ project }: { project: RecordItem['project'] }) {
  return (
    <Link
      href={'/projects/' + project.id}
      target="_blank"
      rel="noopener noreferrer"
      className="admin-project-link"
      aria-label={project.title + ' 상세 페이지 (새 탭)'}
    >
      {project.title} <ArrowUpRight aria-hidden />
    </Link>
  )
}

function managementHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-AX-Management': '1',
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
  }
}
const actions = {
  approve: '구분 승인',
  reject: '구분 반려',
  withdraw: '본인 탈퇴',
  edit: '정보 수정',
  suspend: '이용 정지',
  resume: '정지 해제',
  delete: '회원 삭제',
  restore: '복구',
}
type MemberAction = keyof typeof actions
type Activity = { actor: string; action: MemberAction | keyof typeof labels; created: number }
function MemberTools({
  member: m,
  students,
  scope,
  token,
  options,
  onChange,
}: {
  member: Member
  students: Member[]
  scope: string
  token: string
  options: Record<'track' | 'role', string[]>
  onChange: (action: MemberAction, profile?: Record<string, string>) => Promise<boolean>
}) {
  const [editing, edit] = useState(false)
  const [logs, show] = useState<Activity[] | null>(null)
  const [error, report] = useState('')
  const allowed = m.permission !== 'root' && (scope === 'root' || m.permission !== 'admin')
  async function history() {
    if (logs) {
      show(null)
      return
    }
    report('')
    try {
      const res = await fetch('/api/manage/students/' + m.id + '/events', {
        headers: managementHeaders(token),
        cache: 'no-store',
      })
      if (!res.ok) throw Error()
      show(await res.json())
    } catch {
      report('이력을 불러오지 못했어요.')
    }
  }
  return (
    <div className="member-tools">
      <div className="member-buttons">
        <button type="button" onClick={history} aria-expanded={!!logs}>
          관리 이력
        </button>
        {m.pending_role && !m.suspended && (
          <>
            <strong>{m.pending_role} 승인 대기</strong>
            {scope === 'root' && m.can_self_approve && (
              <button type="button" onClick={() => onChange('approve')}>
                내 구분 승인
              </button>
            )}
            {allowed && (
              <>
                <button type="button" onClick={() => onChange('approve')}>
                  승인
                </button>
                <button type="button" onClick={() => onChange('reject')}>
                  반려
                </button>
              </>
            )}
          </>
        )}
        {allowed &&
          (!m.deleted_at ? (
            <>
              <button type="button" onClick={() => edit(!editing)}>
                {editing ? '취소' : '정보 수정'}
              </button>
              <button type="button" onClick={() => onChange(m.suspended ? 'resume' : 'suspend')}>
                {m.suspended ? '정지 해제' : '이용 정지'}
              </button>
              {scope === 'root' && (
                <button type="button" className="member-danger" onClick={() => onChange('delete')}>
                  회원 삭제
                </button>
              )}
            </>
          ) : (
            scope === 'root' && (
              <button type="button" className="solid" onClick={() => onChange('restore')}>
                회원 복구
              </button>
            )
          ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {logs && (
        <div className="member-events">
          {logs.length ? (
            logs.map((log, i) => (
              <p key={i}>
                {new Date(log.created * 1000).toLocaleString('ko-KR')} ·{' '}
                {log.actor === 'key'
                  ? '관리 키'
                  : students.find((s) => s.id === log.actor)?.name || '탈퇴한 관리자'}{' '}
                · {{ ...actions, ...labels }[log.action]}
              </p>
            ))
          ) : (
            <p>관리 이력이 없어요.</p>
          )}
        </div>
      )}
      {editing && !m.deleted_at && (
        <form
          className="member-edit"
          onSubmit={async (e) => {
            e.preventDefault()
            const fields = new FormData(e.currentTarget)
            if (
              await onChange('edit', {
                name: String(fields.get('name')).trim(),
                track: String(fields.get('track') || ''),
                role: String(fields.get('role')),
              })
            )
              edit(false)
          }}
        >
          <label>
            이름
            <input name="name" required maxLength={24} defaultValue={m.name} />
          </label>
          <ProfileFields options={options} role={m.role} track={m.track} />
          <button className="solid">저장</button>
        </form>
      )}
    </div>
  )
}

export default function Admin() {
  const [topics, setTopics] = useState<Topic[]>([])
  async function saveTopic(id: number, data: FormData) {
    lock(true)
    notify('')
    try {
      const result = await fetch('/api/manage/topics?tid=' + id, {
        method: 'POST',
        headers: managementHeaders(token),
        body: JSON.stringify({ ...Object.fromEntries(data), number: data.get('number') || null }),
      })
      if (!result.ok) {
        notify(
          result.status === 409
            ? '이미 사용 중인 차수 또는 주제명이에요.'
            : result.status === 403
              ? '관리 권한을 확인하고 다시 로그인해 주세요.'
              : '차수와 주제명, 소개를 확인해 주세요.',
        )
        return false
      }
      setTopics(await result.json())
      notify('프로젝트 주제를 저장했어요.')
      return true
    } catch {
      notify('주제를 저장하지 못했어요. 연결을 확인해 주세요.')
      return false
    } finally {
      lock(false)
    }
  }
  const [scope, setScope] = useState('')
  const [keyword, setKeyword] = useState('')
  async function updateOption(kind: 'track' | 'role', label: string, form?: HTMLFormElement) {
    const remove = !form
    if (busy) return
    if (
      remove &&
      !window.confirm(
        '「' + label + '」 항목을 선택 목록에서 삭제할까요? 기존 회원의 프로필과 댓글은 유지돼요.',
      )
    )
      return
    lock(true)
    report('')
    try {
      const result = await fetch('/api/manage/options', {
        method: remove ? 'DELETE' : 'POST',
        headers: managementHeaders(token),
        body: JSON.stringify({ kind, label }),
      })
      if (result.status === 403) {
        authorize('')
        set(null)
        setScope('')
        switchTab('프로젝트')
        notify('다시 로그인해 주세요.')
        return
      }
      if (result.status === 409) {
        report(remove ? '이미 삭제됐거나 마지막 남은 항목이에요.' : '이미 등록된 항목이에요.')
        return
      }
      if (!result.ok) throw Error()
      setOptions(await result.json())
      form?.reset()
      report(label + (remove ? ' 항목을 삭제했어요.' : ' 항목을 추가했어요.'))
    } catch {
      report('저장하지 못했어요. 연결을 확인해 주세요.')
    } finally {
      lock(false)
    }
  }
  async function grant(member: Member, permission: keyof typeof labels) {
    if (
      !window.confirm(
        member.name +
          ' (' +
          member.id.slice(0, 10) +
          ')님의 권한을 ' +
          labels[permission] +
          '(으)로 변경할까요?',
      )
    )
      return
    lock(true)
    try {
      const result = await fetch('/api/manage/permissions/' + member.id, {
        method: 'PUT',
        headers: managementHeaders(token),
        body: JSON.stringify({ permission }),
      })
      if (result.status === 403) {
        window.location.reload()
        return
      }
      if (!result.ok) throw Error()
      setStudents((list) => list.map((m) => (m.id === member.id ? { ...m, permission } : m)))
      notify(member.name + '님의 권한을 변경했어요.')
    } catch {
      notify('권한을 변경하지 못했어요. 다시 시도해 주세요.')
    } finally {
      lock(false)
    }
  }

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
      (q.title + ' ' + teamLabel(q)).toLowerCase().includes(query.trim().toLowerCase()),
  )
  function openEditor(value: number) {
    edit(value)
    notify('')
    window.scrollTo(0, 0)
  }
  const [students, setStudents] = useState<Member[]>([])
  const [group, choose] = useState('활동 중')
  function status(m: Member) {
    return m.deleted_at ? '회원 휴지통' : m.suspended ? '이용 정지' : '활동 중'
  }
  function inGroup(m: Member, g: string) {
    return g === '승인 대기' ? !!m.pending_role && status(m) === '활동 중' : status(m) === g
  }
  const groups = ['활동 중', '승인 대기', '이용 정지', '회원 휴지통']
  const matches = students.filter(
    (m) =>
      inGroup(m, group) &&
      [m.name, m.track, m.role, m.id.slice(0, 10)]
        .join(' ')
        .toLowerCase()
        .includes(keyword.trim().toLowerCase()),
  )
  async function changeMember(m: Member, action: MemberAction, profile?: Record<string, string>) {
    const hint = {
      approve: m.pending_role + ' 자격을 확인했나요? 관리 권한은 추가되지 않아요.',
      reject: '기존 구분은 유지돼요.',
      withdraw: '',
      delete:
        '즉시 로그아웃되고 좋아요와 관리 권한이 사라져요. 댓글은 익명으로 유지되며 30일 뒤 회원 정보가 영구 삭제돼요.',
      restore: '일반 회원으로 복구합니다. 좋아요와 기존 관리 권한은 복원되지 않아요.',
      suspend: '모든 기기에서 로그아웃되고 로그인이 제한돼요.',
      resume: '다시 로그인할 수 있어요.',
      edit: '변경한 이름은 이전 댓글과 연결된 팀원 소개에도 적용돼요.',
    }
    if (
      busy ||
      !window.confirm(
        m.name + ' (' + m.id.slice(0, 10) + ') · ' + actions[action] + '할까요?\n' + hint[action],
      )
    )
      return false
    lock(true)
    try {
      const headers = managementHeaders(token)
      const result = await fetch(
        '/api/manage/students/' +
          m.id +
          '/' +
          action +
          (['approve', 'reject'].includes(action)
            ? '?requested=' + encodeURIComponent(m.pending_role || '')
            : ''),
        {
          method: 'POST',
          headers,
          body: profile ? JSON.stringify(profile) : undefined,
        },
      )
      if (!result.ok) {
        notify(
          result.status === 410
            ? '30일 복구 기간이 지났어요.'
            : result.status === 422
              ? '이름, 트랙, 구분을 확인해 주세요.'
              : '회원 상태와 관리 권한을 다시 확인해 주세요.',
        )
        return false
      }
      const list = await fetch('/api/manage/students', { headers, cache: 'no-store' })
      if (!list.ok) throw Error()
      setStudents(await list.json())
      notify(m.name + ' · ' + actions[action] + ' 완료')
      return true
    } catch {
      notify('처리 결과를 확인하지 못했어요. 새로고침해 주세요.')
      return false
    } finally {
      lock(false)
    }
  }

  const [options, setOptions] = useState<{ track: string[]; role: string[] }>({
    track: [],
    role: [],
  })
  const [feedback, report] = useState('')
  const [token, authorize] = useState('')
  const p = items?.find((i) => i.project.id === id)?.project
  const startEditing = useEffectEvent((pid: number) => {
    void request(undefined, undefined, true, pid)
  })
  useEffect(() => {
    const pid = Number(new URLSearchParams(window.location.search).get('edit'))
    if (!Number.isSafeInteger(pid) || pid <= 0) return
    const timer = window.setTimeout(() => startEditing(pid), 0)
    return () => window.clearTimeout(timer)
  }, [])
  async function request(
    data?: FormData,
    target?: RecordItem['project'],
    google = false,
    requestedId = 0,
  ) {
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
      if (!access && !google && !scope) {
        const auth = await fetch('/api/admin/token', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + key },
        })
        if (!auth.ok) throw Error('관리 키를 확인해 주세요.')
        access = (await auth.json()).access_token
      }
      const headers = managementHeaders(access)
      function checkAuth(response: Response) {
        if (response.status === 403) {
          authorize('')
          setScope('')
          set(null)
          setStudents([])
          switchTab('프로젝트')
          throw Error(
            access
              ? '관리 키를 다시 입력해 주세요.'
              : 'Google 로그인 상태와 부여받은 관리 권한을 확인해 주세요.',
          )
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
            gallery: JSON.parse(String(data.get('gallery') || '[]')),
            details,
            published: data.has('published'),
          }),
        })
        checkAuth(r)
        if (r.status === 413)
          throw Error(
            '한 번에 올리는 이미지 용량이 너무 커요. 파일을 줄이거나 나눠서 저장해 주세요.',
          )
        if (r.status === 422) {
          const detail = (await r.json()).detail
          if (typeof detail === 'string') throw Error(detail)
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
      const level = r.headers.get('X-AX-Scope') || 'own'
      if (level !== 'own') {
        const list = await fetch('/api/manage/students', { headers, cache: 'no-store' })
        checkAuth(list)
        if (!list.ok) throw Error('회원 정보를 불러오지 못했어요.')
        const form = await fetch('/api/auth/profile', { cache: 'no-store' })
        if (!form.ok) throw Error('항목을 불러오지 못했어요.')
        setOptions((await form.json()).options)
        setStudents(await list.json())
      } else setStudents([])
      const topicList = await fetch('/api/topics', { cache: 'no-store' })
      if (!topicList.ok) throw Error('프로젝트 주제를 불러오지 못했어요.')
      setTopics(await topicList.json())
      const records: RecordItem[] = await r.json()
      switchTab(level === 'own' || requestedId ? '프로젝트' : '대시보드')
      setScope(level)
      set(records)
      change('')
      authorize(access)
      const allowed =
        requestedId && records.some(({ project }) => project.id === requestedId && !project.deleted)
      edit(allowed ? requestedId : -1)
      if (requestedId) {
        window.history.replaceState(null, '', '/admin')
        if (!allowed) notify('수정 권한이 없거나 삭제된 프로젝트예요.')
      }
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
        <strong>
          {scope === 'own'
            ? '내 프로젝트'
            : scope === 'admin'
              ? '전체 관리자'
              : scope === 'root'
                ? '최고 관리자'
                : '관리자'}
        </strong>
        {scope === 'root' && !token && <SupportLink admin />}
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
            <p>
              권한을 받은 회원은{' '}
              <Link className="underline" href="/login">
                Google 로그인
              </Link>{' '}
              후 아래 버튼을 눌러 주세요.
            </p>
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
              <button
                type="button"
                className="solid mb-6"
                onClick={() => request(undefined, undefined, true)}
              >
                로그인한 계정으로 관리하기
              </button>
              <details>
                <summary>관리 키로 접속 · 권한 부여</summary>
                <label>
                  관리 키<input type="password" required onChange={(e) => change(e.target.value)} />
                </label>
                <button className="solid">열기</button>
              </details>
            </form>
          ) : (
            <>
              {id < 0 && (
                <nav>
                  {(scope === 'own'
                    ? ['프로젝트', '휴지통']
                    : [
                        '대시보드',
                        '프로젝트',
                        '휴지통',
                        '댓글 관리',
                        '공지사항',
                        '신고 관리',
                        '주제 관리',
                        '회원 관리',
                        '프로필 설정',
                      ]
                  ).map((t) => (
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
              {tab === '공지사항' && <Announcements headers={managementHeaders(token)} />}
              {tab === '신고 관리' && <Reports headers={managementHeaders(token)} />}
              {tab === '대시보드' && <Dashboard token={token} topics={topics} />}
              {tab === '회원 관리' && (
                <>
                  <section className="members">
                    <h1>
                      회원 관리 <small>{matches.length}명</small>
                    </h1>
                    <div className="member-tabs">
                      {groups.map((g) => (
                        <button
                          key={g}
                          aria-pressed={group === g}
                          onClick={() => {
                            choose(g)
                            notify('')
                            setKeyword('')
                          }}
                        >
                          {g} <b>{students.filter((m) => inGroup(m, g)).length}</b>
                        </button>
                      ))}
                    </div>
                    <p>
                      {group === '회원 휴지통'
                        ? '삭제 후 30일 동안 복구할 수 있어요. 만료되면 개인정보가 자동 삭제돼요.'
                        : group === '이용 정지'
                          ? '정지를 해제하면 기존 권한으로 다시 로그인할 수 있어요.'
                          : '회원 코드를 확인해 동명이인을 구분하세요.'}
                    </p>
                    <input
                      type="search"
                      aria-label="회원 검색"
                      placeholder="이름, 트랙, 구분, 회원 코드 검색"
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                    />
                    {!matches.length && <p className="py-8 text-center">해당 회원이 없어요.</p>}
                    {matches.map((m) => (
                      <div key={JSON.stringify(m)} className="admin-line project-row">
                        <div>
                          <strong>{m.name}</strong>
                          <p>{[m.track, m.role || '구분 미선택'].filter(Boolean).join(' · ')}</p>
                          <code>{m.id.slice(0, 10)}</code>
                          {m.deleted_at && (
                            <p>
                              복구 기한 ·{' '}
                              {new Date((m.deleted_at + 2592000) * 1000).toLocaleString('ko-KR')}
                            </p>
                          )}
                          <NameHistory member={m} token={token} />
                        </div>
                        {m.permission === 'root' ? (
                          <span>최고 관리자</span>
                        ) : scope === 'root' && !m.suspended && !m.deleted_at ? (
                          <select
                            aria-label={m.name + ' 관리 권한'}
                            value={m.permission}
                            onChange={(e) => grant(m, e.target.value as keyof typeof labels)}
                          >
                            {Object.entries(labels).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span>{labels[m.permission]}</span>
                        )}
                        <MemberTools
                          member={m}
                          students={students}
                          token={token}
                          options={options}
                          scope={scope}
                          onChange={(action, data) => changeMember(m, action, data)}
                        />
                      </div>
                    ))}
                  </section>
                </>
              )}
              {tab === '프로필 설정' && (
                <>
                  <section className="option-manager">
                    <h2>프로필 항목 관리</h2>
                    <p>
                      구분은 관리자 권한과 별개예요. 교육 트랙과 구분은 각각 하나 이상 남겨 주세요.
                    </p>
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
                            void updateOption(kind, label, form)
                          }}
                        >
                          <strong>{title}</strong>
                          <div className="tech">
                            {options[kind].map((label) => (
                              <span key={label}>
                                {label}
                                <button
                                  type="button"
                                  aria-label={title + ' ' + label + ' 삭제'}
                                  disabled={options[kind].length === 1}
                                  title={
                                    options[kind].length === 1
                                      ? '최소 한 개의 항목이 필요해요.'
                                      : '삭제'
                                  }
                                  onClick={() => updateOption(kind, label)}
                                >
                                  <Trash2 />
                                </button>
                              </span>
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
                </>
              )}
              {tab === '댓글 관리' && <Moderation headers={managementHeaders(token)} />}
              {tab === '주제 관리' && <TopicManager topics={topics} save={saveTopic} />}
              {(tab === '프로젝트' || trash) && id < 0 && (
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
                      placeholder="프로젝트명, 조 번호, 팀명 검색"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <select
                      aria-label="프로젝트 주제"
                      className="topic-filter"
                      value={stage}
                      onChange={(e) => filter(e.target.value)}
                    >
                      <option value="">전체 주제</option>
                      {topics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {topicLabel(t)}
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
                          {projectTopic(topics, q.stage)} · {teamLabel(q)}{' '}
                          {!trash && (
                            <span data-public={q.published}>{q.published ? '공개' : '비공개'}</span>
                          )}
                        </p>
                        <strong>
                          {!trash && q.published ? <ProjectTitleLink project={q} /> : q.title}
                        </strong>
                        {q.shared ? (
                          <p>공동 관리</p>
                        ) : (
                          !trash && <TeamAccess pid={q.id} headers={managementHeaders(token)} />
                        )}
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
                          {!q.shared && (
                            <button className="danger" onClick={() => request(undefined, q)}>
                              <Trash2 />
                              삭제
                            </button>
                          )}
                        </>
                      )}
                    </article>
                  ))}
                </>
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
                    {p?.published && (
                      <div className="editor-detail-link">
                        <ProjectTitleLink project={p} />
                      </div>
                    )}
                    <label>
                      작품명
                      <input name="title" maxLength={80} required defaultValue={p?.title} />
                    </label>
                    <label>
                      프로젝트 주제
                      <select
                        name="stage"
                        className="w-full mt-2 mb-4"
                        required
                        defaultValue={p?.stage ?? ''}
                      >
                        <option disabled value="">
                          주제를 선택하세요
                        </option>
                        {topics.map((t) => (
                          <option key={t.id} value={t.id}>
                            {topicLabel(t)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <TeamFields number={p?.team} name={p?.team_name ?? ''} />
                    <label>
                      한 줄 소개 (최대 40자)
                      <input
                        name="description"
                        required
                        maxLength={40}
                        defaultValue={intro(p).summary}
                        placeholder="예시) 가까운 러닝 크루를 찾고 함께 달리는 서비스"
                      />
                    </label>
                    <label>
                      상세 설명 (선택)
                      <textarea
                        name="overview"
                        rows={6}
                        defaultValue={intro(p).overview}
                        placeholder="어떤 문제를 해결하고 싶었나요? 팀의 기획 의도와 사용 방법을 소개해 주세요."
                      />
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
                    <CoverField existing={p?.cover} token={token} />
                    <FeatureImages existing={p?.gallery} token={token} />
                    <TeamEditor token={token} initial={p?.details?.members} />
                    <p>기술 스택과 주요 기능은 한 줄에 하나씩 입력해 주세요.</p>
                    <label>
                      기술 스택
                      <textarea name="stack" defaultValue={p?.details?.stack.join('\n')} />
                    </label>
                    <label>
                      주요 기능
                      <textarea name="features" defaultValue={p?.details?.features.join('\n')} />
                    </label>
                    <fieldset className="link-fields">
                      <legend>프로젝트 링크</legend>
                      <p>등록한 링크만 공개돼요. 노션 페이지의 열람 권한도 확인해 주세요.</p>
                      {projectLinks.map(({ field, label, icon, placeholder }) => (
                        <label key={field}>
                          <span className="flex items-center gap-2">
                            <Image src={icon} width={18} height={18} alt="" unoptimized />
                            {label}
                          </span>
                          <input
                            name={field}
                            type="url"
                            placeholder={placeholder}
                            defaultValue={p?.details?.[field] ?? ''}
                          />
                        </label>
                      ))}
                    </fieldset>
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
