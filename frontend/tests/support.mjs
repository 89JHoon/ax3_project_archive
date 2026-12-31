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
    if (path.endsWith('/verify')) verified = true
    if (path.endsWith('/code') || path.endsWith('/verify')) return route.fulfill({ status: 204 })
    if (path.endsWith('/open')) return route.fulfill({ json: { ...ticket, posts } })
    if (path.endsWith('/reply')) {
      posts.push({ ...req.postDataJSON(), staff: true, created: 1 })
      return route.fulfill({ json: {} })
    }
    if (req.method() === 'POST') {
      ticket = { ...req.postDataJSON(), id: 'sample', updated: 1, status: '접수', unread: true }
      posts.push({ body: ticket.body, staff: false, created: 1 })
      return route.fulfill({ json: ticket })
    }
    return route.fulfill({
      json: {
        member: root,
        root,
        mail: true,
        email: verified ? 'user@example.com' : '',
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
  await page.locator('input[type=email]').fill('user@example.com')
  await page.getByRole('checkbox').check()
  await click('인증번호 받기')
  await fill('code', '123456')
  await click('인증하고 문의함 열기')
  await click('새 문의 작성')
  await fill('name', '방문자')
  await fill('title', '계정 선택 오류')
  await fill('body', '로그인 문의')
  await page.getByRole('checkbox').check()
  await check()
  await click('문의 보내기')
  await page.getByText('로그인 문의', { exact: true }).waitFor()
  assert.equal(ticket.email, 'user@example.com')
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
