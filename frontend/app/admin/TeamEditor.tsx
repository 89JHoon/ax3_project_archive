import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { emptyMember, toTeamMember, type MemberEntry, type TeamMember } from '../teamMember'

export default function TeamEditor({ initial = [] }: { initial?: MemberEntry[] }) {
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
          <div className="member-fields">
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
