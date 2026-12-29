import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const origin = 'http://localhost:3013'
const member = {
  name: '테스트회원',
  track: 'AX3',
  role: '수강생',
  permission: 'admin',
  id: '1234567890',
}
const topics = [
  { id: 1, number: 1, title: 'AI 프론트엔드', description: '주제 소개' },
  { id: 2, number: 2, title: 'AI 백엔드', description: '백엔드 소개' },
  { id: 3, number: 3, title: 'RAG Agent 프로젝트', description: 'RAG 소개' },
  { id: 6, number: null, title: 'AI Kaggle 프로젝트', description: '특별 프로젝트' },
]
const projects = [1, 2].map((id) => ({
  id,
  title: '모바일 테스트 프로젝트',
  description: '소개입니다.',
  cover: '/api/covers/1',
  gallery: ['/api/features/1/demo'],
  team: 2,
  team_name: '프로젝트팀',
  stage: id,
  published: true,
  deleted: false,
  details: null,
}))
const items = projects.map((project) => ({
  project,
  likes: 0,
  liked: false,
  comments: [{ ...member, body: '질문입니다', category: 'question', id: 1, mine: false }],
}))
const student = { name: '김수아', student_id: 'a'.repeat(32), tasks: '검색 구현' }
const fixtures = {
  announcements: [{ id: 1, title: '테스트 공지', body: '오픈 전 확인', updated: 1800000000 }],
  'manage/reports': [
    {
      id: 1,
      project: 1,
      title: '작품',
      comment: 1,
      reason: '스팸·광고',
      status: '접수',
      published: true,
      created: 1800000000,
    },
  ],
  'manage/roster': [
    { id: student.student_id, name: student.name, track: member.track, hint: '123456' },
  ],
  archive: { ...member, items, topics },
  topics,
  'auth/profile': {
    profile: member,
    authenticated: true,
    memberCode: '1234567890',
    options: { track: [member.track], role: [member.role, '초청 전문가'] },
  },
  'admin/token': { access_token: 'fixture' },
  manage: items.map(({ project }) => ({ project, names: [] })),
  'manage/students': [member],
  ['manage/students/' + member.id + '/name-history']: [
    { previous: '이전이름', current: member.name, changed_at: 1780000000 },
  ],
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
    if (
      ['features/1/demo', 'covers/1', 'manage/preview/1/cover', 'manage/preview/1/demo'].includes(
        key,
      )
    )
      return route.fulfill({ path: 'public/design.png' })
    if (key === 'manage/students/' + member.id + '/approve') {
      assert.equal(url.searchParams.get('requested'), '매니저')
      fixtures['manage/students'] = [{ ...member, permission: 'root', role: '매니저' }]
      return route.fulfill({ status: 204 })
    }
    if (key === 'participate/1' && route.request().postDataJSON().like) {
      items[0].liked = !items[0].liked
      return route.fulfill({ json: true })
    }
    if (
      key === 'manage/students/' + member.id + '/delete' ||
      key === 'manage/students/' + member.id + '/restore'
    ) {
      fixtures['manage/students'] = [
        { ...member, deleted_at: key.endsWith('delete') ? Math.floor(Date.now() / 1000) : null },
      ]
      return route.fulfill({ status: 204 })
    }
    if (key === 'auth/profile' && route.request().method() === 'POST') {
      const fields = route.request().postDataJSON()
      fixtures.me = { ...fixtures.me, ...fields }
      fixtures[key].profile = { ...member, ...fields }
      return route.fulfill({ json: { ready: true } })
    }
    return route.fulfill({
      json: url.searchParams.has('count') ? 1 : (fixtures[key] ?? []),
      headers: { 'x-ax-scope': 'root' },
    })
  })
  let issues = []
  for (const width of [320, 375, 430, 768]) {
    const site = width === 430 ? null : 'https://demo.example.org/' + 'a'.repeat(45)
    items[0].liked = width === 375 || width === 768
    items[0].likes = items[0].liked ? 1234 : 0
    projects[0].link = site
    const github = width === 375 || width === 768 ? 'https://github.com/example/demo' : null
    const notion = width === 430 || width === 768 ? 'https://team.notion.site/demo' : null
    projects[0].details = {
      members: ['김수아 | 디자인 | 홈 화면', student],
      features: [],
      stack: [],
      github,
      notion,
    }
    projects[1].details = {
      ...projects[0].details,
      members: [{ ...student, leader: true, tasks: 'API 개발' }],
    }
    projects[1].team = 3
    projects[0].team_name =
      width === 320 ? '긴팀명'.repeat(13) : width === 375 ? null : '프로젝트팀'
    const expectedTeam = projects[0].team_name ? '2조(B조)_ ' + projects[0].team_name : '2조(B조)'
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
          '.admin-panel,.composer,.conversation,.detail,.my-profile,.spot,.sectionTitle,.admin-line,.post-types,.filters,.roster li,.team-editor fieldset',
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
      if (path === '/me') {
        const edit = page.getByRole('button', { name: '내 정보 수정' })
        await page.getByRole('button', { name: /좋아요/ }).click()
        await edit.click()
        const input = page.getByPlaceholder('이름을 입력해 주세요')
        await input.fill('취소할이름')
        await page.getByRole('button', { name: '취소' }).click()
        await edit.click()
        assert.notEqual(await input.inputValue(), '취소할이름')
        const roleSelect = page.locator('select[name=role]')
        const trackSelect = page.locator('select[name=track]')
        await roleSelect.selectOption('초청 전문가')
        assert.ok(await trackSelect.isDisabled())
        await check('초청 전문가')
        await roleSelect.selectOption(member.role)
        assert.equal(await trackSelect.inputValue(), member.track)
        await check('profile editor')
        if (process.env.PROFILE_PREVIEW && width === 375)
          await page.screenshot({ path: process.env.PROFILE_PREVIEW, fullPage: true })
        const name = '이름' + width
        await input.fill(name)
        await page.getByRole('button', { name: '변경 사항 저장' }).click()
        await page.getByText(name + '님의 활동').waitFor()
        assert.equal(
          await page.getByRole('button', { name: /좋아요/ }).getAttribute('aria-pressed'),
          'true',
        )
        assert.equal(page.url(), origin + '/me')
        fixtures.me = { ...fixtures.me, ...member }
        fixtures['auth/profile'].profile = member
      }
      if (path === '/login') {
        await page.getByPlaceholder('이름을 입력해 주세요').fill('새이름')
        assert.equal(await page.locator('input[name=name]').inputValue(), '새이름')
      }
      if (path === '/') {
        assert.equal(await page.locator('.gallery .project-team').first().innerText(), expectedTeam)
        await page.getByText('테스트 공지', { exact: true }).click()
        await page.getByText('오픈 전 확인').waitFor()
        const nav = page.locator('.topic-tabs')
        await nav.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const top = await nav.evaluate((el) => el.getBoundingClientRect().top)
        const banner = await page.locator('.discover').getAttribute('href')
        for (const [label, count] of [
          ['1차', 1],
          ['2차', 1],
          ['3차', 0],
          ['전체', 2],
        ]) {
          await nav.getByRole('button', { name: label, exact: true }).click()
          assert.equal(page.url(), origin + '/')
          assert.equal(await page.locator('.discover').getAttribute('href'), banner)
          assert.equal(await page.locator('.gallery article').count(), count)
          assert.ok(
            Math.abs((await nav.evaluate((el) => el.getBoundingClientRect().top)) - top) < 2,
          )
          if (count === 1)
            assert.equal(
              await page.locator('.gallery .project').getAttribute('href'),
              '/projects/' + label[0],
            )
        }
        const search = page.getByRole('searchbox', { name: '검색' })
        await nav.getByRole('button', { name: '2차', exact: true }).click()
        await search.focus()
        const before = await page
          .locator('.topic-tabs')
          .evaluate((el) => el.getBoundingClientRect().top)
        for (const [word, count] of [
          ['3조', 1],
          ['없는프로젝트', 0],
          ['', 1],
        ]) {
          await search.fill(word)
          assert.equal(page.url(), origin + '/')
          assert.equal(await page.locator('.discover').getAttribute('href'), banner)
          assert.equal(await page.locator('.gallery article').count(), count)
          assert.ok(
            Math.abs((await nav.evaluate((el) => el.getBoundingClientRect().top)) - before) < 2,
          )
        }
      }
      if (path === '/projects/1') {
        assert.equal(await page.locator('.detail .project-team').innerText(), expectedTeam)
        const heart = page.locator('.actions button[aria-pressed]')
        assert.equal(await heart.getAttribute('aria-pressed'), String(items[0].liked))
        assert.equal(await heart.locator('span').innerText(), items[0].liked ? '1,234' : '0')
        if (process.env.LIKE_PREVIEW && [375, 430].includes(width))
          await page.locator('.actions').screenshot({ path: '/private/tmp/like-' + width + '.png' })
        assert.equal(await page.getByText('프로젝트 신고').count(), 0)
        const gallery = page.locator('.project-gallery')
        const size = await gallery.boundingBox()
        assert.ok(size.width > 250 && Math.abs(size.height - (size.width * 338) / 488) < 2)
        await page.getByRole('button', { name: '다음 이미지' }).click()
        assert.equal((await gallery.boundingBox()).height, size.height)
        assert.equal(await gallery.locator('span:visible').innerText(), '2 / 2')
        const expand = page.getByRole('button', { name: '이미지 크게 보기' })
        await expand.click()
        const viewer = page.getByRole('dialog', { name: '프로젝트 이미지 확대' })
        assert.equal(await viewer.locator('span').innerText(), '2 / 2')
        await viewer.getByLabel('다음 이미지').click()
        assert.equal(await viewer.locator('span').innerText(), '1 / 2')
        await page.keyboard.press('ArrowLeft')
        assert.equal(await viewer.locator('span').innerText(), '2 / 2')
        await viewer.getByLabel('이전 이미지').click()
        await page.keyboard.press('Escape')
        await viewer.waitFor({ state: 'hidden' })
        assert.equal(
          await gallery.locator('.project-gallery-controls:visible span').innerText(),
          '1 / 2',
        )
        await expand.click()
        await viewer.getByLabel('확대 보기 닫기').click()
        await page.getByRole('button', { name: '댓글 신고' }).click()
        await page.getByLabel('댓글 신고 사유').selectOption('권리 침해')
        await page.getByRole('button', { name: '신고 접수' }).click()
        await page.getByText('신고를 접수했어요.').waitFor()
        const visit = page.locator('.detail .visit')
        if (site) {
          assert.equal(await visit.getAttribute('href'), site)
          assert.equal(await visit.getAttribute('target'), '_blank')
          assert.ok(!(await visit.innerText()).includes(site))
          assert.ok(
            (await visit.boundingBox()).y + (await visit.boundingBox()).height <=
              (await page.locator('.actions').boundingBox()).y,
          )
        } else {
          assert.equal(await visit.count(), 0)
          assert.equal(await page.locator('.site-empty').count(), 1)
        }
        const expected = [github, notion].filter(Boolean)
        assert.equal(await page.locator('.project-links').count(), 1)
        assert.equal(
          await page.locator('.project-links .missing-link').count(),
          2 - expected.length,
        )
        assert.equal(await page.locator('.project-links img').count(), 2)
        assert.deepEqual(
          await page.locator('.project-links a').evaluateAll((links) => links.map((a) => a.href)),
          expected,
        )
        assert.equal(await page.locator('.student-link').count(), 1)
        await page.getByRole('button', { name: /김수아.*참여작 2/ }).click()
        const dialog = page.getByRole('dialog')
        assert.equal(await dialog.locator('a').count(), 2)
        assert.match(await dialog.innerText(), /3조.*팀장/)
        assert.equal(await dialog.locator('a').last().getAttribute('href'), '/projects/2')
        await check('portfolio')
        await dialog.getByRole('button', { name: '닫기' }).click()
        assert.equal(await page.locator('.roster + .project-links a').count(), expected.length)
        if (width === 768) {
          const buttons = await page
            .locator('.project-links a')
            .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().top))
          assert.ok(buttons[1] >= buttons[0] + 50)
        }
      }
      await check(path)
    }
    await page.locator('summary').first().click()
    await page.locator('input[type=password]').fill('fixture')
    await page.getByText('열기', { exact: true }).click()
    await page.locator('.metrics').waitFor()
    await check('dashboard')
    await page.locator('nav').getByText('공지사항').click()
    await page.getByLabel('공지 제목').fill('신규 공지')
    await check('공지사항')
    await page.locator('nav').getByText('신고 관리').click()
    await page.getByRole('button', { name: '댓글 삭제' }).waitFor()
    await check('신고 관리')
    for (const tab of ['회원 관리', '주제 관리', '프로젝트']) {
      await page.locator('nav').getByText(tab, { exact: true }).click()
      await page.locator('.project-row').first().waitFor()
      if (tab === '회원 관리') {
        await page.getByText('이름 변경 이력', { exact: true }).click()
        await page.getByText('이전이름 → 테스트회원').waitFor()
        await page.getByRole('button', { name: '정보 수정', exact: true }).click()
        await check('회원 정보 수정')
        page.once('dialog', (dialog) => dialog.accept())
        await page.getByRole('button', { name: '회원 삭제' }).click()
        await page.getByRole('button', { name: /회원 휴지통.*1/ }).click()
        await page.getByText(/복구 기한/).waitFor()
        await check('회원 휴지통')
        page.once('dialog', (dialog) => dialog.accept())
        await page.getByRole('button', { name: '회원 복구' }).click()
        await page.getByRole('button', { name: /활동 중.*1/ }).click()
      }
      await check(tab)
    }
    const detailLink = page.locator('.project-row .admin-project-link').first()
    assert.equal(await detailLink.getAttribute('href'), '/projects/1')
    assert.equal(await detailLink.getAttribute('target'), '_blank')
    if (width === 375) {
      const popup = page.waitForEvent('popup')
      await detailLink.click()
      const detail = await popup
      await detail.waitForURL(origin + '/projects/1')
      await detail.close()
    }
    await page.getByText('프로젝트 등록', { exact: true }).first().click()
    await page.locator('.admin-editor').waitFor()
    await page.getByRole('button', { name: '팀원 추가' }).click()
    const picker = page.locator('.member-picker').first()
    const search = picker.getByRole('searchbox')
    assert.equal(await search.evaluate((el) => el.validity.valid), false)
    await picker.getByText('직접 입력').click()
    await page.getByPlaceholder('김민지').fill('민지')
    await page.getByLabel('팀장', { exact: true }).check()
    await page.getByLabel('담당 기능').fill('검색 구현')
    const team = JSON.parse(await page.locator('input[name=members]').inputValue())
    assert.equal(team[0].leader, true)
    assert.deepEqual(team[0], { name: '민지', leader: true, tasks: '검색 구현' })
    assert.equal(await page.locator('.link-fields input[type=url]').count(), 2)
    await page.locator('input[name=team_name]').fill('KANT')
    assert.equal(await page.locator('.team-preview').innerText(), '1조(A조)_ KANT')
    await picker.getByText('수강생 연결').click()
    assert.equal(await search.inputValue(), '민지')
    await picker.getByText(/검색 결과가 없어요/).waitFor()
    await search.fill('ax3 수아')
    await picker.getByRole('button', { name: /김수아/ }).click()
    await picker.getByText('연결됨').waitFor()
    const currentMember = async () =>
      JSON.parse(await page.locator('input[name=members]').inputValue())[0]
    assert.deepEqual(await currentMember(), {
      ...team[0],
      name: student.name,
      student_id: student.student_id,
    })
    await page.getByRole('button', { name: '팀원 추가' }).click()
    assert.equal(await page.getByRole('button', { name: /김수아.*추가됨/ }).isDisabled(), true)
    assert.ok(
      await search.evaluate(
        (el) => el === document.activeElement && el.getBoundingClientRect().bottom <= innerHeight,
      ),
    )
    await page.getByRole('button', { name: '팀원 추가' }).click()
    assert.equal(await page.locator('.team-editor fieldset').count(), 2)
    await page.getByRole('button', { name: '팀원 1 삭제' }).click()
    assert.equal((await currentMember()).student_id, student.student_id)
    await picker.getByText('직접 입력').click()
    assert.equal(await page.getByPlaceholder('김민지').inputValue(), student.name)
    assert.equal((await currentMember()).student_id, undefined)
    await picker.getByText('수강생 연결').click()
    await picker.getByRole('button', { name: /김수아/ }).click()
    assert.match(await page.locator('.image-guide').innerText(), /1600 × 900px/)
    if (width === 320) {
      const portrait = await page.evaluate(() => {
        const canvas = document.createElement('canvas')
        canvas.width = 100
        canvas.height = 400
        canvas.getContext('2d').fillRect(0, 0, 100, 400)
        return canvas.toDataURL().split(',')[1]
      })
      await page
        .locator('input[type=file]')
        .first()
        .setInputFiles({
          name: 'portrait.png',
          mimeType: 'image/png',
          buffer: Buffer.from(portrait, 'base64'),
        })
      const preview = page.locator('.cover-preview img')
      await preview.scrollIntoViewIfNeeded()
      await preview.evaluate((img) => img.decode())
      assert.equal(await preview.evaluate((img) => img.naturalHeight), 400)
      assert.equal(await preview.evaluate((img) => getComputedStyle(img).objectFit), 'contain')
      assert.match(
        await preview.evaluate((img) => getComputedStyle(img.parentElement, '::before').filter),
        /blur/,
      )
    }
    await check('editor')
    console.log(width, 'checked')
  }
  fixtures['manage/students'] = [
    { ...member, permission: 'root', pending_role: '매니저', can_self_approve: true },
  ]
  await page.goto(origin + '/admin')
  await page.getByText('로그인한 계정으로 관리하기').click()
  await page.locator('nav').getByText('회원 관리').click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByText('내 구분 승인', { exact: true }).click()
  await page.getByText('AX3 · 매니저', { exact: true }).waitFor()
  assert.equal(await page.getByText('내 구분 승인', { exact: true }).count(), 0)
  fixtures.archive.permission = 'own'
  fixtures.me.projects = [projects[0]]
  await page.goto(origin + '/projects/1')
  await page.getByRole('link', { name: '프로젝트 수정' }).click()
  await page.locator('.admin-editor').waitFor()
  assert.equal(await page.getByLabel('작품명').inputValue(), projects[0].title)
  assert.equal(
    await page.locator('.admin-editor .admin-project-link').getAttribute('href'),
    '/projects/1',
  )
  const beforeAdd = JSON.parse(await page.locator('input[name=members]').inputValue())
  await page.getByRole('button', { name: '팀원 추가' }).click()
  assert.ok(
    await page
      .locator('.team-editor fieldset')
      .first()
      .getByRole('searchbox')
      .evaluate((el) => el === document.activeElement),
  )
  assert.deepEqual(
    JSON.parse(await page.locator('input[name=members]').inputValue()).slice(1),
    beforeAdd,
  )
  await page.getByRole('button', { name: '팀원 1 삭제' }).click()
  await page.getByText('현재 대표 이미지').waitFor()
  for (const selector of ['.cover-preview img', '.feature-thumb img']) {
    const preview = page.locator(selector).first()
    await preview.scrollIntoViewIfNeeded()
    await preview.evaluate((img) => img.decode())
    assert.match(
      new URL(await preview.getAttribute('src'), origin).pathname,
      /^\/api\/manage\/preview\//,
    )
  }
  await page.locator('input[type=file]').first().setInputFiles('public/design.png')
  await page.locator('.cover-preview img[src^="data:"]').waitFor()
  await page.getByText('선택 취소', { exact: true }).click()
  await page.locator('.cover-preview img[src*="/api/manage/preview/"]').waitFor()
  await page.goto(origin + '/projects/2')
  await page.locator('.conversation').waitFor()
  assert.equal(await page.locator('.edit-project').count(), 0)
  fixtures.me.projects = [{ ...projects[1], shared: true }]
  await page.reload()
  await page.locator('.edit-project').waitFor()
  fixtures.manage = fixtures.manage.filter(({ project }) => project.id === 2)
  await page.goto(origin + '/admin?edit=1')
  await page.getByText('수정 권한이 없거나 삭제된 프로젝트예요.').waitFor()
  assert.equal(await page.locator('.admin-editor').count(), 0)
  fixtures.archive.permission = 'member'
  await page.goto(origin + '/projects/1')
  await page.locator('.conversation').waitFor()
  assert.equal(await page.locator('.edit-project').count(), 0)
  fixtures.archive.name = ''
  items[0].liked = false
  await page.goto(origin + '/projects/1')
  const guestHeart = page.locator('.actions button[aria-pressed]')
  await guestHeart.click()
  await page.locator('.actions button[aria-pressed=true]').waitFor()
  await guestHeart.click()
  await page.locator('.actions button[aria-pressed=false]').waitFor()
  fixtures.archive.name = member.name
  fixtures.archive.items = Array.from({ length: 19 }, (_, i) => ({
    ...items[0],
    project: { ...projects[0], id: i + 1, title: '작품 ' + (i + 1) },
  }))
  await page.goto(origin)
  const link = page.locator('.discover')
  await link.waitFor()
  assert.equal(await page.locator('.gallery article').count(), 19)
  const order = []
  for (let i = 1; i <= 5; i++) {
    assert.match(await page.locator('.pager').innerText(), new RegExp('0' + i + ' / 05'))
    order.push(await link.getAttribute('href'))
    await page.getByRole('button', { name: '다음 작품' }).click()
  }
  assert.equal(new Set(order).size, 5)
  assert.equal(await link.getAttribute('href'), order[0])
  await page.getByRole('button', { name: '이전 작품' }).click()
  assert.equal(await link.getAttribute('href'), order[4])
  fixtures.archive.items = fixtures.archive.items.slice(0, 5).map((item, i) => ({
    ...item,
    project: {
      ...item.project,
      title: i === 1 ? '긴 프로젝트 제목 '.repeat(7) : 'AX' + i,
      team_name: i === 2 ? '긴 팀명 '.repeat(7) : '팀',
      description: i === 3 ? '긴 소개글 '.repeat(50) : '소개',
    },
  }))
  for (const width of [320, 375, 430, 760, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 920 })
    await page.goto(origin)
    await link.waitFor()
    const layout = () =>
      page.evaluate(() =>
        ['.spot', '.poster', '.poster .cover', '.discover', '.pager', '#list'].map((selector) => {
          const { width, height, x, y } = document.querySelector(selector).getBoundingClientRect()
          return [width, height, x + scrollX, y + scrollY]
        }),
      )
    for (const selector of ['.spot-text .project-name', '.gallery .project-name']) {
      const sizes = await page.locator(selector).evaluateAll((nodes) =>
        nodes.map((n) => ({
          size: parseFloat(getComputedStyle(n).fontSize),
          lines: n.offsetHeight / parseFloat(getComputedStyle(n).lineHeight),
          long: n.textContent.includes('긴 프로젝트'),
        })),
      )
      assert.ok(sizes.find((s) => s.long).size < sizes.find((s) => !s.long).size)
      assert.ok(sizes.every((s) => s.lines <= 2.1 && s.size >= 16))
    }
    const initial = await layout()
    for (let i = 0; i < 5; i++) {
      await page.getByRole('button', { name: '다음 작품' }).click()
      assert.deepEqual(await layout(), initial, '배너 영역 이동 ' + width)
      assert.equal(await page.locator('.spot').getByRole('heading').count(), 1)
    }
    await page.goto(origin + '/projects/2')
    const title = page.locator('.info .project-name')
    assert.equal(await title.innerText(), fixtures.archive.items[1].project.title.trim())
    assert.ok(
      await title.evaluate(
        (n) =>
          parseFloat(getComputedStyle(n).fontSize) <
            parseFloat(getComputedStyle(n.parentElement).fontSize) &&
          n.scrollWidth <= n.clientWidth + 1,
      ),
    )
    console.log(width, 'banner stable, titles fit')
  }
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
