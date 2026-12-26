export function teamLabel(project: { team: number; team_name: string | null }) {
  return [project.team + '팀', project.team_name].filter(Boolean).join(' · ')
}
