const production = process.env.APP_ENV === 'production' || process.env.VERCEL_ENV === 'production'
function origin(key, fallback) {
  const raw = process.env[key] || (!production && fallback)
  if (!raw) throw new Error(key + ' 설정이 필요합니다.')
  const url = new URL(raw)
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (production &&
      (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new Error(key + ' 원본 주소를 확인하세요.')
  return url.origin
}
const api = origin('API_ORIGIN', 'http://127.0.0.1:8013')
if (production && api === origin('SITE_ORIGIN'))
  throw new Error('API_ORIGIN과 SITE_ORIGIN을 구분하세요.')
export default {
  devIndicators: false,
  poweredByHeader: false,
  async rewrites() {
    return [{ source: '/api/:path*', destination: api + '/:path*' }]
  },
}
