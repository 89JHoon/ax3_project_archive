export function intro(project?: { description: string; details: { overview?: string } | null }) {
  const original = project?.description ?? ''
  const line = original.split(/\r?\n/)[0].trim()
  const legacy = original.length > 40 || line !== original
  return {
    summary: line.slice(0, 40).replace(/[\uD800-\uDBFF]$/, ''),
    overview: project?.details?.overview || (legacy ? original : ''),
  }
}
