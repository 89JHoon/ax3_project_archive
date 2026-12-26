'use client'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Login from '../Login'
export default function LoginPage() {
  const router = useRouter()
  return (
    <main className="login-page">
      <section className="modal">
        <Login done={() => router.replace('/')} />
        <Link className="block mt-6 text-sm" href="/">
          ← 로그인 없이 둘러보기
        </Link>
      </section>
    </main>
  )
}
