export type TeamMember = {
  name: string
  tasks: string
  leader?: boolean
  student_id?: string
}

export type MemberEntry = string | TeamMember

// 기존 프로젝트의 "이름 | 역할 | 담당 기능" 형식도 읽는다.
export function toTeamMember(entry: MemberEntry): TeamMember {
  if (typeof entry !== 'string') return entry
  const [name, role = '', ...tasks] = entry.split('|').map((field) => field.trim())
  return { name, tasks: tasks.join(' | ') || role }
}

export function emptyMember(): TeamMember {
  return { name: '', tasks: '' }
}
