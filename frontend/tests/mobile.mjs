import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const origin = 'http://localhost:3013'
const member = {
  name: '테스트회원',
  track: 'AX Agentic AI 3기',
  role: '수강생',
  permission: 'admin',
  id: '1234567890',
}
const topics = [
  { id: 1, number: 1, title: 'AI 프론트엔드', description: '주제 소개' },
  { id: 6, number: null, title: 'AI Kaggle 프로젝트', description: '특별 프로젝트' },
]
const projects = [1, 2].map((id) => ({
  id,
  title: '모바일 테스트 프로젝트',
  description: '소개입니다.',
  cover: '0',
  team: 2,
  team_name: '프로젝트팀',
  stage: 1,
  published: true,
  deleted: false,
  details: null,
}))
const items = projects.map((project) => ({
  project,
  likes: 0,
  liked: false,
  comments: [{ ...member, body: '질문입니다', category: 'question', id: 1, mine: true }],
}))
const fixtures = {
  archive: { ...member, items, topics },
  topics,
  'auth/profile': {
    profile: member,
    authenticated: true,
    options: { track: [member.track], role: [member.role] },
  },
  'admin/token': { access_token: 'fixture' },
  manage: items.map(({ project }) => ({ project, names: [] })),
  'manage/students': [member],
  'manage/dashboard': {
    members: 1,
    projects: projects.map((p) => ({ ...p, likes: 2, comments: 3 })),
    published: 2,
    private: 0,
    trash: 0,
  },
  me: { ...member, projects, likes: [], comments: [] },
  notifications: [{ pid: 1, comment: 1, name: '테스트', title: '테스트 프로젝트', body: '질문' }],
}
try {
  const page = await browser.newPage({ isMobile: true, hasTouch: true })
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 120))
  })
  page.setDefaultTimeout(5000)
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (!url.pathname.startsWith('/api/')) return route.continue()
    const key = url.pathname.slice(5)
    return route.fulfill({
      json: url.searchParams.has('count') ? 1 : (fixtures[key] ?? []),
      headers: { 'x-ax-scope': 'root' },
    })
  })
  let issues = []
  for (const width of [320, 375, 430, 768]) {
    await page.setViewportSize({ width, height: 820 })
    async function check(name) {
      const problems = await page.evaluate(() => {
        const errors = []
        if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('page overflow')
        const a = document.querySelector('.discover')?.getBoundingClientRect()
        const b = document.querySelector('.pager')?.getBoundingClientRect()
        if (a && b && a.right > b.left && a.bottom > b.top && a.top < b.bottom)
          errors.push('banner overlap')
        for (const el of document.querySelectorAll(
          '.admin-panel,.composer,.conversation,.detail,.my-profile,.spot,.sectionTitle,.admin-line,.post-types,.filters',
        )) {
          if (el.scrollWidth > el.clientWidth + 2) errors.push(el.className)
        }
        return errors
      })
      if (problems.length) issues.push({ width, name, problems })
    }
    for (const [path, selector] of [
      ['/', '.discover'],
      ['/projects/1', '.conversation'],
      ['/login', 'select'],
      ['/me', '.activity-row'],
      ['/notifications', '.activity-row'],
      ['/admin', 'summary'],
    ]) {
      await page.goto(origin + path)
      await page.locator(selector).first().waitFor()
      await check(path)
    }
    await page.locator('summary').first().click()
    await page.locator('input[type=password]').fill('fixture')
    await page.getByText('열기', { exact: true }).click()
    await page.locator('.metrics').waitFor()
    await check('dashboard')
    for (const tab of ['회원 · 설정', '주제 관리', '프로젝트']) {
      await page.locator('nav').getByText(tab, { exact: true }).click()
      await page.locator('.project-row').first().waitFor()
      await check(tab)
    }
    await page.getByText('프로젝트 등록', { exact: true }).first().click()
    await page.locator('.admin-editor').waitFor()
    await check('editor')
    console.log(width, 'checked')
  }
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
