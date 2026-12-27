import { useState, useEffect } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { emptyMember, toTeamMember, type MemberEntry, type TeamMember } from '../teamMember'

type Student = { id: string; name: string; track: string; hint: string }
export default function TeamEditor({
  initial = [],
  token,
}: {
  initial?: MemberEntry[]
  token: string
}) {
  const [students, setStudents] = useState<Student[]>([])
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
  const [members, setMembers] = useState(() => initial.map(toTeamMember))
  function update(index: number, change: Partial<TeamMember>) {
    setMembers((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)))
  }
  return (
    <section className="team-editor">
      <div className="admin-line">
        <h3>팀원 소개 · {members.length}명</h3>
        <button
          type="button"
          disabled={members.length >= 50}
          onClick={() => setMembers([...members, emptyMember()])}
        >
          <Plus />
          팀원 추가
        </button>
      </div>
      <p>공개에 동의한 정보만 입력해 주세요. 소개를 추가해도 프로젝트 관리 권한은 생기지 않아요.</p>
      <p>
        수강생을 선택하면 이름을 눌러 다른 조에서 참여한 공개 프로젝트도 볼 수 있어요. 직접 입력한
        이름은 연결되지 않아요.
      </p>
      {error && (
        <p role="alert">수강생 목록을 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.</p>
      )}
      <input type="hidden" name="members" value={JSON.stringify(members)} />
      {members.map((m, i) => (
        <fieldset key={i}>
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
                  setMembers(members.filter((_, n) => n !== i))
              }}
            >
              <Trash2 />
              삭제
            </button>
          </div>
          <label>
            수강생 연결
            <select
              value={m.student_id ?? ''}
              onChange={(e) => {
                const student = students.find((s) => s.id === e.target.value)
                update(i, { student_id: student?.id, name: student?.name ?? m.name })
              }}
            >
              <option value="">직접 입력 · 연결 안 함</option>
              {m.student_id && !students.some((s) => s.id === m.student_id) && (
                <option value={m.student_id}>{m.name} · 기존 연결</option>
              )}
              {students.map((s) => (
                <option
                  key={s.id}
                  value={s.id}
                  disabled={members.some((other, j) => j !== i && other.student_id === s.id)}
                >
                  {s.name} · {s.track} · 회원 코드 끝 {s.hint}
                </option>
              ))}
            </select>
          </label>
          <div className="member-fields">
            <label>
              이름
              <input
                required
                pattern=".*\S.*"
                maxLength={50}
                readOnly={!!m.student_id}
                value={m.name}
                onChange={(e) => update(i, { name: e.target.value })}
                placeholder="김민지"
              />
            </label>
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
      ))}
    </section>
  )
}
