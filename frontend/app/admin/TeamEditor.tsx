import { useState, useEffect, useRef, useLayoutEffect } from 'react'
import { Plus, Trash2, CheckCircle2, Search, Pencil, UserRound } from 'lucide-react'
import { emptyMember, toTeamMember, type MemberEntry, type TeamMember } from '../teamMember'

type Student = { id: string; name: string; track: string; hint: string }
type Row = { id: number; member: TeamMember; manual: boolean; query: string }
function row(id: number, member: TeamMember, manual: boolean): Row {
  return { id, member, manual, query: '' }
}
function matches(student: Student, query: string) {
  const text = [student.name, student.track, student.hint].join(' ').toLowerCase()
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}
export default function TeamEditor({
  initial = [],
  token,
}: {
  initial?: MemberEntry[]
  token: string
}) {
  const [students, setStudents] = useState<Student[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/manage/roster', {
      headers: { 'X-AX-Management': '1', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then(setStudents)
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [token])
  const [rows, setRows] = useState(() =>
    initial.map((entry, index) => {
      const member = toTeamMember(entry)
      return row(index, member, !member.student_id)
    }),
  )
  const nextId = useRef(initial.length)
  const firstRow = useRef<HTMLFieldSetElement>(null)
  const adding = useRef(false)
  function focusFirstRow() {
    const field = firstRow.current
    if (!field) return
    field
      .querySelector<HTMLInputElement>('input:not([type=checkbox])')
      ?.focus({ preventScroll: true })
    field.scrollIntoView({ block: 'start' })
  }
  useLayoutEffect(() => {
    if (!adding.current) return
    adding.current = false
    focusFirstRow()
  }, [rows])
  function addMember() {
    const first = rows[0]
    if (
      first &&
      !first.member.student_id &&
      !first.member.name.trim() &&
      !first.member.tasks.trim() &&
      !first.query.trim() &&
      !first.member.leader
    ) {
      focusFirstRow()
      return
    }
    adding.current = true
    const added = row(nextId.current++, emptyMember(), false)
    setRows((old) => [added, ...old])
  }
  const members = rows.map((r) => r.member)
  function patch(index: number, change: Partial<Row>) {
    setRows((old) => old.map((r, i) => (i === index ? { ...r, ...change } : r)))
  }
  function update(index: number, change: Partial<TeamMember>) {
    patch(index, { member: { ...members[index], ...change } })
  }
  return (
    <section className="team-editor">
      <div className="admin-line">
        <h3>팀원 소개 · {members.length}명</h3>
        <button type="button" disabled={members.length >= 50} onClick={addMember}>
          <Plus />
          팀원 추가
        </button>
      </div>
      <p>
        ‘본인 프로젝트 관리’ 권한이 있는 수강생을 연결하면 저장 후 이 프로젝트의 비공개 내용과 공개
        상태도 수정할 수 있어요. 직접 입력한 이름에는 수정 권한이 생기지 않아요.
      </p>
      <p>공개에 동의한 정보만 입력해 주세요.</p>
      <input type="hidden" name="members" value={JSON.stringify(members)} />
      {rows.map(({ id, member: m, manual, query }, i) => {
        const linked = students?.find((student) => student.id === m.student_id)
        const results = students?.filter((student) => matches(student, query)) ?? []
        return (
          <fieldset key={id} ref={i === 0 ? firstRow : undefined}>
            <div className="admin-line">
              <b>팀원 {i + 1}</b>
              <button
                type="button"
                aria-label={'팀원 ' + (i + 1) + ' 삭제'}
                onClick={() => {
                  if (
                    (!m.name && !m.tasks) ||
                    confirm((m.name || '팀원 ' + (i + 1)) + ' 소개를 목록에서 뺄까요?')
                  )
                    setRows(rows.filter((_, n) => n !== i))
                }}
              >
                <Trash2 />
                삭제
              </button>
            </div>
            <div className="member-picker">
              <div
                className="member-modes"
                role="group"
                aria-label={'팀원 ' + (i + 1) + ' 등록 방식'}
              >
                <button
                  type="button"
                  aria-pressed={!manual}
                  onClick={() => {
                    if (manual) patch(i, { manual: false, query: m.name })
                  }}
                >
                  <UserRound aria-hidden />
                  수강생 연결
                </button>
                <button
                  type="button"
                  aria-pressed={manual}
                  onClick={() =>
                    patch(i, { manual: true, query: '', member: { ...m, student_id: undefined } })
                  }
                >
                  <Pencil aria-hidden />
                  직접 입력
                </button>
              </div>
              {manual ? (
                <>
                  <label>
                    이름
                    <input
                      required
                      pattern=".*\S.*"
                      maxLength={50}
                      value={m.name}
                      onChange={(e) => update(i, { name: e.target.value })}
                      placeholder="김민지"
                    />
                  </label>
                  <small>이름만 표시돼요. 회원 계정과 연결되지 않아요.</small>
                </>
              ) : m.student_id ? (
                <div className="linked-member" role="status">
                  <div>
                    <strong>
                      <CheckCircle2 aria-hidden />
                      연결됨
                    </strong>
                    <b>{linked?.name ?? m.name}</b>
                    {linked && (
                      <small>
                        {linked.track} · 코드 끝 {linked.hint}
                      </small>
                    )}
                  </div>
                  <button type="button" onClick={() => update(i, { student_id: undefined })}>
                    변경
                  </button>
                </div>
              ) : (
                <>
                  <label className="student-search">
                    <Search aria-hidden />
                    <input
                      type="search"
                      aria-label="수강생 검색"
                      placeholder="이름 또는 트랙 검색"
                      autoComplete="off"
                      ref={(el) => {
                        el?.setCustomValidity(
                          '목록에서 수강생을 선택하거나 직접 입력으로 전환해 주세요.',
                        )
                      }}
                      value={query}
                      onChange={(e) => patch(i, { query: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault()
                      }}
                    />
                  </label>
                  {error ? (
                    <p role="alert">
                      수강생 목록을 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.
                    </p>
                  ) : !students ? (
                    <p role="status">수강생을 불러오는 중…</p>
                  ) : !results.length ? (
                    <p role="status">
                      {query
                        ? '검색 결과가 없어요. 이름이나 트랙을 확인해 주세요.'
                        : '등록된 수강생이 없어요.'}
                    </p>
                  ) : (
                    <>
                      <small aria-live="polite">
                        {results.length}명 · 연결할 수강생을 선택해 주세요.
                      </small>
                      <div className="student-results" key={query}>
                        {results.map((student) => {
                          const taken = members.some((other) => other.student_id === student.id)
                          return (
                            <button
                              key={student.id}
                              type="button"
                              disabled={taken}
                              onClick={() =>
                                patch(i, {
                                  member: { ...m, name: student.name, student_id: student.id },
                                  query: '',
                                })
                              }
                            >
                              <span>
                                <b>{student.name}</b>
                                <small>
                                  {student.track} · 코드 끝 {student.hint}
                                </small>
                              </span>
                              <span>{taken ? '추가됨' : '선택'}</span>
                            </button>
                          )
                        })}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
            <div className="member-fields">
              <label className="self-center">
                <input
                  type="checkbox"
                  className="w-auto! mr-2!"
                  checked={!!m.leader}
                  onChange={(e) => update(i, { leader: e.target.checked })}
                />
                팀장
              </label>
            </div>
            <label>
              담당 기능
              <textarea
                rows={2}
                maxLength={500}
                value={m.tasks}
                onChange={(e) => update(i, { tasks: e.target.value })}
                placeholder="로그인 화면과 프로젝트 검색 구현"
              />
            </label>
          </fieldset>
        )
      })}
    </section>
  )
}
