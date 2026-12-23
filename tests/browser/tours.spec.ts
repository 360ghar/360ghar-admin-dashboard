import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import type { AdminAIJob } from '@/types/tours'

// Browser checks for the 360 Tours admin pages. Every `/api/v1` call is mocked: nothing reaches a real backend.

type Role = 'admin' | 'agent'
type Theme = 'dark' | 'light'

interface Seen {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
}

/** Server state that the mocked writes change. */
interface ToursState {
  balance: number
  adjusted: number
  approved: boolean
  seen: Seen[]
}

const screenshotDir = 'artifacts/screenshots'
const accountId = '00000000-0000-4000-8000-000000000042'

/** The dev server logs these two messages on every page (plan baseline). Any other console error fails a test. */
const KNOWN_CONSOLE_MESSAGES = [/Encountered a script tag while rendering React component/, /THREE\.Clock/]

const paged = (items: unknown[] = []) => ({ items, next_cursor: null, has_more: false, limit: 20, total: null })

// A historical stitch can have a GPU queue and no recorded GPU usage.
const failedGpuJob = {
  id: 'job-gpu-failed',
  job_type: 'pano_stitch_v3',
  status: 'failed',
  queue: 'gpu',
  user_id: 5,
  tour_id: '3f2b9c1e-0000-4000-8000-000000000001',
  scene_id: null,
  progress: 0,
  attempts: 1,
  max_attempts: 3,
  cost_credits: 4, // Use a different value from the current rate to check historical charges.
  gpu_seconds: null,
  gpu_cost_usd: null,
  external_id: null,
  locked_by: null,
  error_message: 'not_implemented: no GPU provider is configured in P0. The credits were refunded.',
  created_at: '2026-12-18T09:00:00Z',
  started_at: '2026-12-18T09:00:04Z',
  completed_at: '2026-12-18T09:00:05Z',
  run_after: null,
  lease_until: null,
  heartbeat_at: null,
  queue_wait_s: 4.2,
  run_s: 1.1,
} satisfies AdminAIJob

const cpuStitch = {
  ...failedGpuJob,
  id: 'job-cpu-done',
  job_type: 'pano_stitch_v3',
  status: 'completed',
  queue: 'cpu',
  user_id: 8,
  progress: 100,
  max_attempts: 2,
  cost_credits: 5,
  error_message: null,
  completed_at: '2026-12-18T09:00:30Z',
  run_s: 26,
} satisfies AdminAIJob

const preprocess = {
  ...cpuStitch,
  id: 'job-prepare',
  job_type: 'pano_preprocess',
  max_attempts: 3,
  cost_credits: 0,
} satisfies AdminAIJob

const jobs = [preprocess, cpuStitch, failedGpuJob]

const ravi = {
  id: 5,
  full_name: 'Ravi Kumar',
  email: 'ravi@example.com',
  role: 'agent',
  is_active: true,
  is_verified: true,
  created_at: '2026-12-01T00:00:00Z',
}

const flaggedTour = {
  tour_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  title: 'Sunset Villa walkthrough',
  user_id: 5,
  status: 'published',
  visibility: 'public',
  moderation_status: 'flagged',
  moderation_note: 'Reported: the tour shows the house next door.',
  moderated_by: 1,
  moderated_at: '2026-12-18T10:00:00Z',
  updated_at: '2026-12-18T10:00:00Z',
}

const reviewRevision = 'b'.repeat(64)
const previewPath = `/admin/tours/${flaggedTour.tour_id}/preview`
const mediaPath = `${previewPath}/media/${'a'.repeat(32)}`
const previewPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFElEQVR4nGNsP/OIARtgwipKlgQA2eMCPUtbsxUAAAAASUVORK5CYII=', 'base64')

const rejectedTour = {
  ...flaggedTour,
  tour_id: '9b2d7c41-1111-4000-8000-000000000002',
  title: 'Old Office tour',
  moderation_status: 'rejected',
  moderation_note: 'Faces of people are not blurred.',
}

/** Small values only: `formatNumber` is en-IN, so 1000 and more get group separators. */
const summary = (state: ToursState) => ({
  user_id: 5,
  tier: 'agent',
  monthly_grant: 200,
  period: '2026-12',
  balance: state.balance,
  used: 60,
  refunded: 5,
  adjusted: state.adjusted,
  resets_at: '2027-01-01T00:00:00Z',
  costs: { analyze_scene: 1, pano_stitch_v3: 5, pano_preprocess: 0 },
  granted_by: null,
})

function watchConsole(page: Page) {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (!KNOWN_CONSOLE_MESSAGES.some((known) => known.test(text))) problems.push(text)
  })
  page.on('pageerror', (error) => problems.push(error.message))
  return { expectClean: () => expect(problems).toEqual([]) }
}

async function installToursFixture(page: Page, role: Role, theme: Theme): Promise<ToursState> {
  const state: ToursState = { balance: 155, adjusted: 10, approved: false, seen: [] }
  const user = {
    id: 1,
    supabase_user_id: accountId,
    role,
    full_name: role === 'admin' ? 'Admin Test' : 'Agent Test',
    email: `${role}@360ghar.com`,
    is_active: true,
    is_verified: true,
    agent_id: role === 'agent' ? 7 : null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }

  await page.addInitScript(({ id, selectedTheme }) => {
    const now = Math.floor(Date.now() / 1000)
    localStorage.setItem('theme', selectedTheme)
    localStorage.setItem('sb-test-auth-token', JSON.stringify({
      access_token: 'browser-test-access',
      refresh_token: 'browser-test-refresh',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: now + 3600,
      user: { id, aud: 'authenticated', role: 'authenticated', email: 'test@360ghar.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
    }))
  }, { id: accountId, selectedTheme: theme })

  await page.route('https://test.supabase.co/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: accountId } }) })
  })

  await page.route('**/health', (route) => route.fulfill({
    json: { status: 'healthy', startup_degraded: false, timestamp: '2026-12-18T10:00:00Z', version: 'test' },
  }))
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace('/api/v1', '')
    const method = request.method()
    const text = request.postData()
    const body: unknown = text ? JSON.parse(text) : null
    state.seen.push({ method, path, query: url.searchParams, body })

    let status = 200
    let reply: unknown = paged()
    if (path === '/users/profile') reply = user
    else if (path === '/users/5') reply = ravi
    else if (path === '/users' && method === 'GET') reply = paged([ravi])
    else if (path === '/admin/tours/jobs') {
      reply = paged(jobs.filter((job) => (['user_id', 'job_type', 'queue', 'status', 'tour_id'] as const).every((key) =>
        !url.searchParams.has(key) || url.searchParams.get(key) === String(job[key]),
      )))
    } else if (path.startsWith('/admin/tours/jobs/')) {
      const job = jobs.find((item) => path === `/admin/tours/jobs/${item.id}`)
      status = job ? 200 : 404
      reply = job ?? { error: { code: 'AI_JOB_NOT_FOUND', message: 'Job not found' } }
    } else if (path === '/admin/tours/entitlements/5' && method === 'GET') reply = summary(state)
    else if (path === '/admin/tours/credits/5/adjust' && method === 'POST') {
      const { delta, note } = body as { delta: number; note: string }
      state.balance += delta
      state.adjusted += delta
      status = 201
      reply = { id: 91, user_id: 5, delta, reason: 'adjust', period: '2026-12', job_id: null, note, created_by: 1, created_at: '2026-12-19T10:00:00Z' }
    } else if (path === previewPath && method === 'GET') {
      reply = {
        review_revision: reviewRevision,
        scenes: [{ title: 'Entrance', image_url: `/api/v1${mediaPath}` }],
        worlds: [],
      }
    } else if (path === mediaPath && method === 'GET') {
      expect(request.headers().authorization).toMatch(/^Bearer .+/)
      await route.fulfill({ status: 200, contentType: 'image/png', body: previewPng })
      return
    } else if (path === '/admin/tours/moderation') {
      const wanted = url.searchParams.get('status')
      if (wanted === 'flagged') reply = paged(state.approved ? [] : [flaggedTour])
      else if (wanted === 'rejected') reply = paged([rejectedTour])
    } else if (path === `/admin/tours/${flaggedTour.tour_id}/moderation` && method === 'POST') {
      state.approved = true
      reply = { ...flaggedTour, moderation_status: 'approved', moderation_note: null, moderated_at: '2026-12-19T10:00:00Z' }
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(reply) })
  })

  return state
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const main = document.getElementById('main-content')
    const root = document.documentElement
    return Math.max(root.scrollWidth - root.clientWidth, main ? main.scrollWidth - main.clientWidth : 0)
  })
  expect(overflow).toBeLessThanOrEqual(2)
}

/** Visible and fully faded in. FadeContent starts at opacity 0, so a reveal that never runs fails here. */
async function expectShown(locator: Locator) {
  await expect(locator).toBeVisible()
  await expect.poll(() => locator.evaluate((element) => {
    let opacity = 1
    for (let node: Element | null = element; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity)
    return opacity
  })).toBeGreaterThan(0.99)
}

/** The `dd` that follows the `dt` with this exact label inside `scope`. */
const fieldValue = (scope: Locator, label: string) =>
  scope.locator('dt').filter({ hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]')

/** The real number in the Balance tile of the summary card ("Balance" is also a ledger row). */
const balanceValue = (page: Page) => fieldValue(page.getByLabel('Credit totals'), 'Balance')

const VIEWS = [
  {
    key: 'jobs',
    path: '/tours/jobs',
    heading: 'Tour jobs',
    checkRow: async (page: Page) => {
      await expect(page.getByRole('button', { name: `Details of job ${failedGpuJob.id}` })).toBeVisible()
      const stitches = page.getByText('Stitch panorama v3', { exact: true })
      await expect(stitches).toHaveCount(2)
      await expect(page.getByText('Prepare panorama', { exact: true })).toBeVisible()
      await expect(page.getByText('Failed', { exact: true }).first()).toBeVisible()
      await stitches.first().scrollIntoViewIfNeeded()
      await expect(stitches.first()).toBeInViewport()
    },
  },
  {
    key: 'credits',
    path: '/tours/credits/5',
    heading: 'Tour credits',
    checkRow: async (page: Page) => {
      await expect(page.getByText('Ravi Kumar · #5 · agent')).toBeVisible()
      await expect(balanceValue(page)).toHaveText('155')
      const costs = page.getByRole('table', { name: 'Credit cost of each job type' })
      await expect(costs.getByRole('row', { name: 'Stitch panorama v3 5', exact: true })).toBeVisible()
      await expect(costs.getByRole('row', { name: 'Prepare panorama 0', exact: true })).toBeVisible()
      await costs.scrollIntoViewIfNeeded()
    },
  },
  {
    key: 'moderation',
    path: '/tours/moderation',
    heading: 'Tour moderation',
    checkRow: async (page: Page) => {
      await expect(page.getByRole('article', { name: flaggedTour.title })).toBeVisible()
      await expect(page.getByRole('form', { name: 'Flag or reject a tour by id' })).toBeVisible()
    },
  },
] as const

for (const theme of ['dark', 'light'] as const) {
  for (const width of [1280, 390]) {
    test(`admin tours pages at ${width}px in ${theme}`, async ({ page }) => {
      const consoleGuard = watchConsole(page)
      await page.setViewportSize({ width, height: 900 })
      // Reduced motion: the screenshots show the final state. The motion test below covers the reveals.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await installToursFixture(page, 'admin', theme)
      mkdirSync(screenshotDir, { recursive: true })
      for (const view of VIEWS) {
        await page.goto(view.path)
        await expect(page.getByRole('heading', { level: 1, name: view.heading })).toBeVisible()
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /light/)
        await view.checkRow(page)
        await expectNoHorizontalOverflow(page)
        await page.screenshot({ path: `${screenshotDir}/tours-${view.key}-${theme}-${width}.png`, fullPage: true })
      }
      consoleGuard.expectClean()
    })
  }
}

test('the stitch type stays the same when the queue filter changes', async ({ page }) => {
  const consoleGuard = watchConsole(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await installToursFixture(page, 'admin', 'dark')
  await page.goto('/tours/jobs?job_type=pano_stitch_v3&queue=cpu')

  const type = page.getByRole('combobox', { name: 'Job type' })
  await expect(type).toHaveText('Stitch panorama v3')
  const table = page.getByRole('table')
  await expect(table.getByRole('cell', { name: 'Stitch panorama v3 CPU' })).toBeVisible()
  await expect(table.getByRole('button', { name: /Details of job/ })).toHaveCount(1)
  await table.getByRole('button', { name: `Details of job ${cpuStitch.id}` }).click()
  const dialog = page.getByRole('dialog', { name: 'Tour job' })
  await expect(fieldValue(dialog, 'Queue')).toHaveText('CPU')
  await expect(fieldValue(dialog, 'Credits')).toHaveText('5')
  await expect(fieldValue(dialog, 'GPU cost')).toHaveText('—')
  await dialog.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Toggle theme' }).click()
  await page.getByRole('menuitem', { name: 'Light' }).click()
  await expect(page.locator('html')).toHaveClass(/light/)
  await page.getByRole('combobox', { name: 'Queue' }).click()
  await page.getByRole('option', { name: 'GPU', exact: true }).click()
  await expect(type).toHaveText('Stitch panorama v3')
  await expect(table.getByRole('cell', { name: 'Stitch panorama v3 GPU' })).toBeVisible()
  await expect(table.getByRole('button', { name: /Details of job/ })).toHaveCount(1)
  consoleGuard.expectClean()
})

test('jobs link to the credits of the owner, the credits link back to the jobs, and the sidebar opens moderation', async ({ page }) => {
  const consoleGuard = watchConsole(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const state = await installToursFixture(page, 'admin', 'dark')

  await page.goto('/tours')
  await expect(page).toHaveURL(/\/tours\/jobs$/)
  await page.getByRole('button', { name: `Details of job ${failedGpuJob.id}` }).click()
  const dialog = page.getByRole('dialog', { name: 'Tour job' })
  await expect(dialog.locator('pre')).toHaveText(failedGpuJob.error_message)
  await expect(fieldValue(dialog, 'Queue')).toHaveText('GPU')
  await expect(fieldValue(dialog, 'Credits')).toHaveText('4')
  // Null GPU values show a dash, not $0.00 or 0 s.
  await expect(fieldValue(dialog, 'GPU cost')).toHaveText('—')
  await expect(fieldValue(dialog, 'GPU time')).toHaveText('—')
  await dialog.getByRole('link', { name: 'User #5' }).click()

  await expect(page).toHaveURL(/\/tours\/credits\/5$/)
  await expect(balanceValue(page)).toHaveText('155')
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(crumbs.getByRole('link', { name: 'Tour Credits' })).toHaveAttribute('href', '/tours/credits')
  await expect(crumbs.getByText('User #5')).toHaveAttribute('aria-current', 'page')

  await page.getByRole('link', { name: 'Jobs of this user' }).click()
  await expect(page).toHaveURL(/\/tours\/jobs\?user_id=5$/)
  await expect(page.getByRole('button', { name: `Details of job ${failedGpuJob.id}` })).toBeVisible()
  const filtered = state.seen.filter((request) => request.path === '/admin/tours/jobs' && request.query.get('user_id') === '5')
  expect(filtered.length).toBeGreaterThan(0)

  // The sidebar opens Admin Tools and 360 Tours for an active tours page, so the other pages are one click away.
  await page.getByRole('link', { name: 'Tour Moderation' }).click()
  await expect(page).toHaveURL(/\/tours\/moderation$/)
  await expect(page.getByRole('article', { name: flaggedTour.title })).toBeVisible()
  consoleGuard.expectClean()
})

test('with motion on, the balance counts to the real number and the moderation cards fade in', async ({ page }) => {
  const consoleGuard = watchConsole(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  const state = await installToursFixture(page, 'admin', 'dark')

  // The page unit tests replace CountUp, so only this check reads the counted number. The adjust comes while the
  // spring of the first count still runs (it needs some seconds to stop): the tiles must show the new values.
  await page.goto('/tours/credits/5')
  const balance = balanceValue(page)
  await balance.scrollIntoViewIfNeeded()
  // The first count takes about 4 s to show the final number. Allow more time on a loaded machine.
  await expect(balance).toHaveText('155', { timeout: 15_000 })
  await page.getByLabel('Credits to add or take away').fill('45')
  await page.getByRole('textbox', { name: 'Reason', exact: true }).fill('Refund for a failed stitch')
  await page.getByRole('button', { name: 'Adjust credits' }).click()
  await expect(page.getByRole('table', { name: 'Adjustments in this session' })).toContainText('+45')
  await expect(balance).toHaveText('200')
  await expect(fieldValue(page.getByLabel('Credit totals'), 'Adjusted')).toHaveText('55')
  expect(state.seen.find((request) => request.method === 'POST' && request.path === '/admin/tours/credits/5/adjust')?.body)
    .toEqual({ delta: 45, note: 'Refund for a failed stitch' })

  // FadeContent mounts again after a tab change. A reveal that does not run leaves the card at opacity 0.
  await page.goto('/tours/moderation')
  const card = page.getByRole('article', { name: flaggedTour.title })
  await expectShown(card)
  await page.getByRole('tab', { name: 'Rejected' }).click()
  await expectShown(page.getByRole('article', { name: rejectedTour.title }))
  await page.getByRole('tab', { name: 'Flagged' }).click()
  await expectShown(card)

  await card.getByRole('button', { name: 'Approve' }).click()
  const dialog = page.getByRole('dialog', { name: 'Approve tour' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(flaggedTour.title)
  await expect(dialog.getByLabel('Note (optional)')).toBeVisible()
  const approve = dialog.getByRole('button', { name: 'Approve' })
  await expect(approve).toBeDisabled()
  await expect(dialog.getByRole('img', { name: 'Panorama for moderation' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Mark reviewed' }).click()
  await expect(approve).toBeEnabled()
  const dialogOverflow = await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)
  expect(dialogOverflow).toBeLessThanOrEqual(2)
  mkdirSync(screenshotDir, { recursive: true })
  await page.screenshot({ path: `${screenshotDir}/tours-moderation-approve-dark-1280.png` })
  await dialog.getByRole('button', { name: 'Approve' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('No flagged tours to review')).toBeVisible()
  // An empty note is not sent.
  expect(state.seen.find((request) => request.method === 'POST' && request.path.endsWith('/moderation'))?.body)
    .toEqual({ action: 'approve', expected_review_revision: reviewRevision })
  consoleGuard.expectClean()
})

test('an agent who opens the tour jobs page lands on access denied', async ({ page }) => {
  const consoleGuard = watchConsole(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const state = await installToursFixture(page, 'agent', 'dark')
  await page.goto('/tours/jobs')
  await expect(page).toHaveURL(/\/access-denied$/)
  await expect(page.getByRole('heading', { name: 'Access Denied' })).toBeVisible()
  expect(state.seen.filter((request) => request.path.startsWith('/admin/tours'))).toEqual([])
  consoleGuard.expectClean()
})
