import { useState } from 'react'

type Props = {
  options: Record<'role' | 'track', string[]>
  role?: string | null
  track?: string
}
export default function ProfileFields({ options, role, track }: Props) {
  const [selected, choose] = useState(role || '')
  const [selectedTrack, chooseTrack] = useState(track || '')
  const expert = selected === '초청 전문가'
  return (
    <>
      <label>
        구분
        <select name="role" required value={selected} onChange={(e) => choose(e.target.value)}>
          <option value="" disabled>
            구분을 선택해 주세요
          </option>
          {role && !options.role.includes(role) && <option value={role}>{role} (기존)</option>}
          {options.role.map((label) => (
            <option key={label}>{label}</option>
          ))}
        </select>
      </label>
      <label>
        교육 트랙
        <select
          name="track"
          onChange={(e) => chooseTrack(e.target.value)}
          disabled={expert}
          required={!expert}
          value={expert ? '' : selectedTrack}
        >
          <option value="" disabled>
            {expert ? '교육 트랙 선택 불필요' : '트랙을 선택해 주세요'}
          </option>
          {track && !options.track.includes(track) && <option value={track}>{track} (기존)</option>}
          {options.track.map((label) => (
            <option key={label}>{label}</option>
          ))}
        </select>
      </label>
    </>
  )
}
