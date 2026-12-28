'use client'

import Script from 'next/script'
import { useCallback, useEffect, useRef, useState } from 'react'

type ProfileForm = {
  pendingRole?: string | null
  needsConsent: boolean
  authenticated: boolean
  memberCode: string | null
  options: { track: string[]; role: string[] }
  profile: { name: string; track: string; role: string | null } | null
}
async function loadForm(signal?: AbortSignal): Promise<ProfileForm> {
  const r = await fetch('/api/auth/profile', { cache: 'no-store', signal })
  if (!r.ok) throw Error()
  return r.json()
}
type Config = { clientId: string; nonce: string }
type GoogleIdentity = {
  initialize: (options: {
    client_id: string
    nonce: string
    callback: (data: { credential: string }) => void
  }) => void
  renderButton: (element: HTMLElement, options: Record<string, string>) => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } }
  }
}

export default function Login({ done, cancel }: { done: () => void; cancel?: () => void }) {
  const mount = useRef<HTMLDivElement>(null)
  const [config, configure] = useState<Config | null>(null)
  const [loaded, ready] = useState(false)
  const [profile, showProfile] = useState<ProfileForm | null>(null)
  const saved = profile?.profile
  const [error, warn] = useState('')
  const [busy, lock] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    loadForm(controller.signal)
      .then(async (form) => {
        if (form.authenticated) {
          showProfile(form)
          return
        }
        const r = await fetch('/api/auth/config', { signal: controller.signal, cache: 'no-store' })
        if (!r.ok) throw Error()
        configure(await r.json())
      })
      .catch(() => {
        if (!controller.signal.aborted) warn('로그인 설정을 불러오지 못했어요.')
      })
    return () => controller.abort()
  }, [])

  const send = useCallback(
    async (path: string, data: object) => {
      lock(true)
      warn('')
      try {
        const r = await fetch('/api/auth/' + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        })
        if (!r.ok) {
          warn(
            r.status === 403
              ? '이용이 제한된 계정이에요. 관리자에게 문의해 주세요.'
              : r.status === 422
                ? '이름, 트랙과 구분을 확인해 주세요.'
                : '인증을 확인하지 못했어요. 로그인 화면을 다시 열어 주세요.',
          )
          return
        }
        if ((await r.json()).ready) done()
        else showProfile(await loadForm())
      } catch {
        warn('연결을 확인해 주세요.')
      } finally {
        lock(false)
      }
    },
    [done],
  )

  useEffect(() => {
    const api = window.google?.accounts.id
    const el = mount.current
    if (!api || !el || !loaded || !config?.clientId || profile) return
    let active = true
    api.initialize({
      client_id: config.clientId,
      nonce: config.nonce,
      callback: ({ credential }) => {
        if (active) void send('google', { credential })
      },
    })
    api.renderButton(el, {
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      locale: 'ko',
    })
    return () => {
      active = false
      el.replaceChildren()
    }
  }, [loaded, config, profile, send])

  return (
    <div className="login-box">
      {!cancel && <small>AX³　/　PROJECT ARCHIVE</small>}
      <h2>
        {profile
          ? saved
            ? '내 정보 수정'
            : '프로필 등록'
          : cancel && !config
            ? '내 정보 수정'
            : '로그인'}
      </h2>
      {profile ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void send('profile', Object.fromEntries(new FormData(e.currentTarget)))
          }}
        >
          <div className="profile-fields">
            <label>
              이름
              <input
                required
                name="name"
                maxLength={24}
                autoComplete="name"
                placeholder="이름을 입력해 주세요"
                defaultValue={saved?.name}
                pattern=".*\S.*"
              />
            </label>
            <label>
              교육 트랙
              <select name="track" required defaultValue={saved?.track ?? ''}>
                <option value="" disabled>
                  트랙을 선택해 주세요
                </option>
                {saved && !profile.options.track.includes(saved.track) && (
                  <option value={saved.track}>{saved.track} (기존)</option>
                )}
                {profile.options.track.map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              구분
              <select name="role" required defaultValue={profile.pendingRole ?? saved?.role ?? ''}>
                <option value="" disabled>
                  구분을 선택해 주세요
                </option>
                {saved?.role && !profile.options.role.includes(saved.role) && (
                  <option value={saved.role}>{saved.role} (기존)</option>
                )}
                {profile.options.role.map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="profile-help">
            <p>
              {profile.pendingRole
                ? profile.pendingRole +
                  ' 승인 대기 중 · 현재 구분을 선택해 저장하면 신청을 취소해요.'
                : '튜터와 매니저는 운영진 승인 후 표시돼요. 신규 신청자는 승인 전까지 수강생으로 표시돼요.'}
            </p>
            <p>댓글에는 현재 이름과 작성 당시의 트랙·구분이 보여요.</p>
            {saved && (
              <p>
                이름을 바꾸면 이전 댓글과 연결된 팀원 소개에도 반영돼요. 변경 이력은 전체 관리자만
                볼 수 있어요.
              </p>
            )}
          </div>
          {profile.memberCode && (
            <details className="mb-3 text-sm text-slate-600">
              <summary className="cursor-pointer">회원 코드 확인</summary>
              <p>관리자가 동명이인을 구분할 때 사용하는 코드예요.</p>
              <code>{profile.memberCode}</code>
            </details>
          )}
          {profile.needsConsent && (
            <fieldset className="consents">
              <legend>가입 및 이용 동의</legend>
              <p>
                계정 확인과 활동 표시를 위해 Google 계정 식별자, 세션, 이름·트랙·구분과 동의·활동
                이력을 처리합니다. 탈퇴 후 30일간 복구를 위해 보관한 뒤 정리합니다. 글 본문은 남을
                수 있습니다. 거부하면 가입과 참여가 제한되며 공개 열람은 가능합니다.
              </p>
              {(['terms', 'privacy'] as const).map((k) => (
                <div key={k}>
                  <label>
                    <input required name={k} value="2026-12-28" type="checkbox" />
                    [필수] {k === 'terms' ? '이용약관' : '개인정보 수집·이용'} 동의
                  </label>
                  <a href={'/' + k} target="_blank" rel="noopener">
                    보기 ↗
                  </a>
                </div>
              ))}
            </fieldset>
          )}
          <div className="profile-save">
            {cancel && (
              <button type="button" disabled={busy} onClick={cancel}>
                취소
              </button>
            )}
            <button disabled={busy} className="solid">
              {busy ? '저장 중…' : saved?.role ? '변경 사항 저장' : '저장하고 시작하기'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p>
            작품은 누구나 볼 수 있어요. 좋아요를 누르거나 글을 남기려면 Google 계정으로 로그인해
            주세요.
          </p>
          {config?.clientId ? (
            <>
              <Script
                src="https://accounts.google.com/gsi/client"
                onReady={() => ready(true)}
                onError={() => warn('Google 로그인을 불러오지 못했어요.')}
              />
              <div className="google-entry" ref={mount} />
            </>
          ) : config ? (
            <p className="login-info">Google 로그인 설정이 아직 완료되지 않았어요.</p>
          ) : (
            !error && <p>로그인 준비 중…</p>
          )}
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-4 text-sm text-slate-600 underline">
        <a href="/terms" target="_blank" rel="noopener">
          이용약관
        </a>
        <a href="/privacy" target="_blank" rel="noopener">
          개인정보 처리방침
        </a>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
