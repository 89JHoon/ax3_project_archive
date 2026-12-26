import { useState } from 'react'
export default function TeamAccess({
  pid,
  headers,
}: {
  pid: number
  headers: Record<string, string>
}) {
  const [members, set] = useState<{ name: string; code: string }[]>([])
  const [busy, lock] = useState(false)
  const [error, report] = useState('')
  const [code, change] = useState('')
  async function sync(method: string, id = '') {
    if (method === 'DELETE' && !confirm('이 회원의 공동 수정 권한을 해제할까요?')) return
    lock(true)
    report('')
    try {
      const res = await fetch(
        '/api/manage/' + pid + '/team' + (id ? '/' + encodeURIComponent(id) : ''),
        { method, headers, cache: 'no-store' },
      )
      if (!res.ok) {
        report(res.status === 422 ? (await res.json()).detail : '권한 또는 연결을 확인해 주세요.')
        return
      }
      set(await res.json())
      change('')
    } catch {
      report('연결을 확인해 주세요.')
    } finally {
      lock(false)
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void sync('GET')
      }}
    >
      <summary>공동 관리자 설정</summary>
      <p>
        프로젝트 관리 권한이 있는 회원의 내 정보에서 코드를 확인하세요. 추가하면 비공개 내용과 공개
        상태도 수정할 수 있어요.
      </p>
      {members.map((m) => (
        <div className="flex items-center gap-2" key={m.code}>
          {m.name} · {m.code}
          <button disabled={busy} onClick={() => sync('DELETE', m.code)}>
            해제
          </button>
        </div>
      ))}
      <form
        className="flex gap-2 items-center"
        onSubmit={(e) => {
          e.preventDefault()
          void sync('PUT', code.trim())
        }}
      >
        <input
          aria-label="공동 관리자 회원 코드"
          placeholder="회원 코드 10자리"
          pattern="[A-Fa-f0-9]{10}"
          value={code}
          required
          onChange={(e) => change(e.target.value)}
        />
        <button disabled={busy}>추가</button>
      </form>
      <p role="status">{error}</p>
    </details>
  )
}
