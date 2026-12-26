import './style.css'
export const metadata = { title: 'AX³ — Project Archive' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
