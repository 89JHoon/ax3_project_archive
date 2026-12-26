'use client'

import Script from 'next/script'
import { useCallback, useEffect, useRef, useState } from 'react'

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

export default function Login({ done }: { done: () => void }) {
  const mount = useRef<HTMLDivElement>(null)
  const [config, configure] = useState<Config | null>(null)
  const [loaded, ready] = useState(false)
  const [profile, showProfile] = useState(false)
  const [error, warn] = useState('')
  const [busy, lock] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/auth/config', { signal: controller.signal, cache: 'no-store' })
      .then((r) => r.json())
      .then(configure)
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
            r.status === 422
              ? '이름과 트랙명을 확인해 주세요.'
              : '인증을 확인하지 못했어요. 로그인 화면을 다시 열어 주세요.',
          )
          return
        }
        if ((await r.json()).ready) done()
        else showProfile(true)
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
      <small>AX³　/　PROJECT ARCHIVE</small>
      <h2>{profile ? '수강생 정보 입력' : '로그인'}</h2>
      {profile ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void send('profile', Object.fromEntries(new FormData(e.currentTarget)))
          }}
        >
          <p>
            처음 한 번만 입력해 주세요. 이름은 작성한 글과 댓글에 공개되고, 트랙명은 관리자만 볼 수
            있어요.
          </p>
          <label>
            교육 트랙명
            <input required name="track" maxLength={80} placeholder="예) AX Agentic AI 3기" />
          </label>
          <label>
            수강생 이름
            <input
              required
              name="name"
              maxLength={24}
              autoComplete="name"
              placeholder="수강생 이름"
            />
          </label>
          <button disabled={busy} className="solid">
            저장하고 시작하기
          </button>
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
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
