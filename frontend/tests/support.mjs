import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
  page.setDefaultTimeout(8000)
  let verified = false,
    root = false,
    ticket
  const posts = []
  await page.route('**/api/support**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    if (path.endsWith('/session')) {
      verified = false
      return route.fulfill({ status: 204 })
    }
    if (path.endsWith('/lookup')) {
      verified = true
      return route.fulfill({ status: 204 })
    }

    if (path.endsWith('/open')) return route.fulfill({ json: { ...ticket, posts } })
    if (path.endsWith('/reply')) {
      posts.push({ ...req.postDataJSON(), staff: true, created: 1 })
      return route.fulfill({ json: {} })
    }
    if (req.method() === 'POST') {
      ticket = { ...req.postDataJSON(), id: 'sample', updated: 1, status: '접수', unread: true }
      posts.push({ body: ticket.body, staff: false, created: 1 })
      verified = true
      return route.fulfill({ json: { ...ticket, receipt: '11111111-22222222-33333333-44444444' } })
    }
    return route.fulfill({
      json: {
        member: root,
        root,
        verified,
        items: ticket ? [ticket] : [],
      },
    })
  })
  const go = async (suffix) => page.goto('http://localhost:3013/support' + suffix)
  const click = (name) => page.getByRole('button', { name }).click()
  const fill = (name, value) => page.locator('[name="' + name + '"]').fill(value)
  const check = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await go('')
  await click('새 문의 작성')
  await fill('name', '방문자')
  await fill('title', '계정 선택 오류')
  await fill('body', '로그인 문의')
  await page.getByRole('checkbox').check()
  await check()
  await click('문의 보내기')
  await page.getByText('로그인 문의', { exact: true }).waitFor()
  assert.equal(ticket.email, undefined)
  const code = await page.locator('code').textContent()
  await check()
  await click('열람 종료')
  await fill('code', code)
  await click('내 문의 확인')
  await click(/계정 선택 오류/)
  await page.getByText('로그인 문의', { exact: true }).waitFor()
  root = true
  await go('?inbox=1')
  await click(/계정 선택 오류/)
  await fill('body', '운영자 답변')
  await click('답변·상태 저장')
  await page.getByText('운영자 답변', { exact: true }).waitFor()
  await check()
  console.log('Support flow passed')
} finally {
  await browser.close()
}
