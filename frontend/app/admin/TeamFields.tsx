import { useState } from 'react'
import { teamLabel } from '../team'

export default function TeamFields({ number = 1, name = '' }: { number?: number; name?: string }) {
  const [group, setGroup] = useState(String(number))
  const [title, setTitle] = useState(name)
  return (
    <>
      <div className="flex gap-4">
        <label>
          조 번호
          <input
            type="number"
            name="team"
            required
            min="1"
            max={2147483647}
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          />
        </label>
        <label>
          팀명 (선택)
          <input
            name="team_name"
            maxLength={40}
            placeholder="예: KANT"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      </div>
      <output className="team-preview">
        {Number.isSafeInteger(Number(group)) && Number(group) > 0 && Number(group) <= 2147483647
          ? teamLabel({ team: Number(group), team_name: title })
          : '조 번호를 입력해 주세요.'}
      </output>
    </>
  )
}
