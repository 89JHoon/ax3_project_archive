type Team = { team: number; team_name: string | null }

export function teamLabel({ team, team_name }: Team) {
  let code = ''
  for (let n = team; n > 0 && Number.isSafeInteger(n); n = Math.floor((n - 1) / 26)) {
    code = String.fromCharCode(65 + ((n - 1) % 26)) + code
  }
  const group = team + '조(' + code + '조)'
  return team_name?.trim() ? group + '_ ' + team_name.trim() : group
}
