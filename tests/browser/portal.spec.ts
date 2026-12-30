import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

type Role = 'admin' | 'agent'
type Theme = 'dark' | 'light'
interface FixtureState {
  failProperties?: boolean
  malformedProperties?: boolean
  propertyDelayMs?: number
  propertyFailureStatus?: number
  deleteStatus?: number
  profileStatus?: number
}

const screenshotDir = 'artifacts/screenshots'
const accountId = '00000000-0000-4000-8000-000000000042'

const property = {
  id: 42,
  title: 'Test Apartment',
  property_type: 'apartment',
  purpose: 'rent',
  status: 'available',
  base_price: 18000,
  city: 'Bengaluru',
  locality: 'Indiranagar',
  bedrooms: 2,
  bathrooms: 1,
  created_at: '2026-09-25T08:00:00Z',
}

async function installFixture(page: Page, role: Role, theme: Theme, state: FixtureState = {}) {
  const user = {
    id: 42,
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

  await page.addInitScript(({ accountId: id, theme: selectedTheme }) => {
    const now = Math.floor(Date.now() / 1000)
    localStorage.setItem('theme', selectedTheme)
    localStorage.setItem('sb-test-auth-token', JSON.stringify({
      access_token: 'browser-test-access',
      refresh_token: 'browser-test-refresh',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: now + 3600,
      user: {
        id,
        aud: 'authenticated',
        role: 'authenticated',
        email: 'test@360ghar.com',
        app_metadata: {},
        user_metadata: {},
        created_at: '2026-01-01T00:00:00Z',
      },
    }))
  }, { accountId, theme })

  await page.route('https://test.supabase.co/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: accountId } }) })
  })

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/api/v1', '')
    const paged = (items: unknown[] = [], total?: number) => ({
      items, next_cursor: null, has_more: false, limit: 20, ...(total === undefined ? {} : { total }),
    })
    let status = 200
    let body: unknown = paged()
    if (path === '/users/profile') {
      status = state.profileStatus ?? 200
      body = status === 200 ? user : { error: { code: 'USER_ACCESS_DENIED', message: 'Access denied' } }
    }
    else if (path === '/customers/access') body = {role:'super',actions:['Task','Note','Brief']}
    else if (path === '/customers/overview') body = {
      open_reports: 4,
      series: [5,8,4,7,4,9,10,8,11,7,9,10,12,11].map((customers,i)=>({start_at:new Date(2026,1,i+1).toISOString(),customers,signups:i%3})),
      trend: [20, 14].map(n => ({ active: n, returning_users: n-6, signups: 6, searches: n*3, callbacks: 3, visits: 1, bookings: 0 })),
      queues: { Priority: 1, Uncontacted: 2, Overdue: 1, Tasks: 4, Unassigned: 3, Inactive: 0, 'No results': 1, Upcoming: 2, Missed: 0, 'Failed payments': 0 },
    }
    else if (path === '/amenities') body = paged()
    else if (path === '/properties') {
      if (state.propertyDelayMs) await new Promise((resolve) => setTimeout(resolve, state.propertyDelayMs))
      if (url.searchParams.get('include_total') === 'true') {
        body = paged([], url.searchParams.get('status') === 'available' ? 1 : 0)
      } else if (state.failProperties) {
        status = state.propertyFailureStatus ?? 503
        body = { error: { code: 'SERVICE_UNAVAILABLE', message: 'Property service unavailable' } }
      } else body = state.malformedProperties ? { items: null, has_more: false } : paged([property])
    } else if (path === '/properties/42' && route.request().method() === 'DELETE') {
      // A delete answers 204 with no body.
      status = state.deleteStatus ?? 204
      body = status === 204 ? null : { error: { code: 'PROPERTY_DELETE_BLOCKED', message: 'This property cannot be deleted now' } }
    } else if (path === '/agents/system/stats') body = {
      total_agents: 2, active_agents: 2, active_users: 12, properties_listed: 1,
      occupancy_rate: 50, total_bookings: 3, total_visits: 6, total_revenue: 54000,
      total_users_served: 12, system_satisfaction_score: 4.5,
      agents_by_type: {}, load_distribution: [],
    }
    else if (path === '/agents/7/stats') body = {
      id: 7,
      stats: { total_users_assigned: 4, user_satisfaction_rating: 4.5, active_conversations: 2, weekly_interactions: 9 },
    }
    else if (path === '/agents/system/workload') body = []
    if (status === 204) {
      await route.fulfill({ status })
      return
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  })

  return state
}

for (const path of ['/agents', '/blogs']) {
  for (const width of [768, 900, 1024, 1280]) {
    test(`${path} toolbar shows its texts in full at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await installFixture(page, 'admin', 'dark')
      await page.goto(path)
      await expect(page.getByPlaceholder(/^Search /)).toBeVisible()
      await page.evaluate(() => document.fonts.load('14px "Inter Variable"'))
      const cut = await page.locator('main input, main button, main [role="combobox"] > span').evaluateAll((all) => all
        .filter((e) => {
          if (!(e instanceof HTMLInputElement)) return e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0
          if (!e.clientWidth) return false
          const style = getComputedStyle(e)
          const pen = document.createElement('canvas').getContext('2d')!
          pen.font = style.font
          return pen.measureText(e.placeholder).width > e.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        })
        .map((e) => (e as HTMLInputElement).placeholder || e.textContent))
      expect(cut).toEqual([])
    })
  }
}

for (const role of ['admin', 'agent'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    for (const width of [1280, 768, 390]) {
      test(`${role} dashboard and properties at ${width}px in ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await installFixture(page, role, theme)
        await page.goto('/dashboard')
        await expect(page.getByRole('heading', { name: `${role === 'admin' ? 'Admin' : 'Agent'} Dashboard` })).toBeVisible()
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /light/)
        await page.goto('/properties')
        await expect(page.getByRole('heading', { name: 'All Properties' })).toBeVisible()
        await expect(page.getByText('Test Apartment').first()).toBeVisible()
        if (width === 390) {
          await expect(page.getByRole('button', { name: 'Delete property' })).toBeVisible()
          await expect(page.getByRole('checkbox', { name: 'Select property' })).toBeVisible()
        }
        // The toolbars stay on one line each, so the list starts on the first screen.
        const top = async (name: string) => (await page.getByRole('button', { name, exact: true }).boundingBox())?.y ?? NaN
        expect(Math.abs(await top('Export current page') - await top(width === 390 ? 'Filters' : 'Open filters'))).toBeLessThan(8)
        if (width !== 390) expect(Math.abs(await top('Choose visible columns') - await top('Table view'))).toBeLessThan(8)
        expect((await page.getByText('Test Apartment').first().boundingBox())?.y).toBeLessThan(800)
        if ((role === 'admin' && theme === 'dark' && width === 1280) ||
            (role === 'agent' && theme === 'light' && width === 390)) {
          mkdirSync(screenshotDir, { recursive: true })
          await page.screenshot({ path: `${screenshotDir}/${role}-${theme}-${width}.png`, fullPage: true })
          if (width === 390) {
            await page.getByText('Test Apartment').first().scrollIntoViewIfNeeded()
            await page.screenshot({ path: `${screenshotDir}/${role}-${theme}-${width}-card.png` })
          }
        }
      })
    }
  }
}

test('property failure shows recovery and offline status', async ({ page, context }) => {
  await page.setViewportSize({ width: 768, height: 900 })
  const state = await installFixture(page, 'admin', 'dark', { failProperties: true })
  await page.goto('/properties')
  await expect(page.getByText('Failed to load properties')).toBeVisible({ timeout: 20_000 })
  mkdirSync(screenshotDir, { recursive: true })
  await page.screenshot({ path: `${screenshotDir}/properties-error-tablet.png`, fullPage: true })
  state.failProperties = false
  await page.getByRole('button', { name: /try again|retry/i }).last().click()
  await expect(page.getByText('Test Apartment').first()).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByText(/offline.*data may be stale/i)).toBeVisible()
  await page.screenshot({ path: `${screenshotDir}/properties-offline-tablet.png`, fullPage: true })
  await context.setOffline(false)
})

test('failed focus refresh keeps current property rows visible', async ({ page }) => {
  const state = await installFixture(page, 'admin', 'dark', { failProperties: false, propertyFailureStatus: 400 })
  await page.goto('/properties')
  await expect(page.getByText('Test Apartment').first()).toBeVisible()
  state.failProperties = true
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByText(/Refresh failed. Showing the last result/)).toBeVisible()
  await expect(page.getByText('Test Apartment').first()).toBeVisible()
})

test('resource permission failure rechecks staff access without logging out an active staff member', async ({ page }) => {
  const state = await installFixture(page, 'admin', 'dark', { propertyFailureStatus: 403 })
  await page.goto('/properties')
  await expect(page.getByText('Test Apartment').first()).toBeVisible()
  state.failProperties = true
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByText(/Refresh failed. Showing the last result/)).toBeVisible()
  await expect(page).toHaveURL(/\/properties/)
})

test('revoked staff access clears visible records after a resource permission failure', async ({ page }) => {
  const state = await installFixture(page, 'admin', 'dark', { propertyFailureStatus: 403 })
  await page.goto('/properties')
  await expect(page.getByText('Test Apartment').first()).toBeVisible()
  state.profileStatus = 403
  state.failProperties = true
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByText('Test Apartment')).toHaveCount(0)
})

test('dirty property form blocks in-app navigation until confirmed', async ({ page }) => {
  await installFixture(page, 'admin', 'dark')
  await page.goto('/properties/new')
  await page.getByRole('textbox', { name: 'Title' }).fill('Unsaved apartment')
  // Wait for each confirm before the next step: the guard opens it from an effect.
  const dismissed = page.waitForEvent('dialog')
  await page.getByRole('link', { name: 'All Properties' }).first().click()
  await (await dismissed).dismiss()
  await expect(page).toHaveURL(/\/properties\/new/)

  const accepted = page.waitForEvent('dialog')
  await page.getByRole('link', { name: 'All Properties' }).first().click()
  await (await accepted).accept()
  await expect(page).toHaveURL(/\/properties$/)
})

test('slow results keep a visible loading state', async ({ page }) => {
  await installFixture(page, 'admin', 'dark', { propertyDelayMs: 900 })
  await page.goto('/properties')
  await expect(page.locator('#main-content .animate-pulse').first()).toBeVisible()
  await expect(page.getByText('Test Apartment').first()).toBeVisible({ timeout: 20_000 })
})

test('malformed property response shows retry instead of empty results', async ({ page }) => {
  const state = await installFixture(page, 'admin', 'dark', { malformedProperties: true })
  await page.goto('/properties')
  await expect(page.getByText('Failed to load properties')).toBeVisible()
  state.malformedProperties = false
  await page.getByRole('button', { name: /try again|retry/i }).last().click()
  await expect(page.getByText('Test Apartment').first()).toBeVisible()
})

test('saved amenity filter waits for names before requesting property rows', async ({ page }) => {
  await installFixture(page, 'admin', 'dark')
  await page.addInitScript((id) => {
    localStorage.setItem(`360ghar:v1:filters_properties:account:${id}`, JSON.stringify({ amenities: [1] }))
  }, accountId)
  // The amenities read sends `limit=100` (it follows next_cursor), so the pattern must allow a query string.
  await page.route(/\/api\/v1\/amenities(\?.*)?$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700))
    // The amenities route is a CursorPage.
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [{ id: 1, title: 'Balcony' }], next_cursor: null, has_more: false, limit: 20, total: null }),
    })
  })
  const listRequests: URL[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/properties' && url.searchParams.get('include_total') !== 'true') listRequests.push(url)
  })
  await page.goto('/properties')
  await expect(page.getByText('Test Apartment').first()).toBeVisible()
  expect(listRequests.length).toBeGreaterThan(0)
  expect(listRequests.every((url) => url.searchParams.getAll('amenities').includes('Balcony'))).toBe(true)
})

test('mobile property actions stay reachable at 200 percent text size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await installFixture(page, 'agent', 'light')
  await page.goto('/properties')
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
  const deleteButton = page.getByRole('button', { name: 'Delete property' })
  await deleteButton.scrollIntoViewIfNeeded()
  await expect(deleteButton).toBeVisible()
  mkdirSync(screenshotDir, { recursive: true })
  await page.screenshot({ path: `${screenshotDir}/property-text-zoom-390.png` })
  const mainOverflow = await page.locator('#main-content').evaluate((element) => element.scrollWidth - element.clientWidth)
  expect(mainOverflow).toBeLessThanOrEqual(2)
  const navLabelsOverlap = await page.getByRole('navigation', { name: 'Mobile navigation' }).evaluate((element) => {
    const labels = [...element.querySelectorAll('span')].map((label) => label.getBoundingClientRect())
    return labels.some((label, index) => index > 0 && label.left < labels[index - 1].right - 1)
  })
  expect(navLabelsOverlap).toBe(false)
})

test('failed delete stays open and can be retried by keyboard', async ({ page }) => {
  const state = await installFixture(page, 'admin', 'dark', { deleteStatus: 422 })
  await page.setViewportSize({ width: 390, height: 900 })
  await page.goto('/properties')
  const deleteButton = page.getByRole('button', { name: 'Delete property' })
  await deleteButton.scrollIntoViewIfNeeded()
  await deleteButton.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(dialog.getByRole('alert')).toContainText('This property cannot be deleted now')
  state.deleteStatus = 204
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(dialog).not.toBeVisible()
})

test('permission failure does not use cached profile for access', async ({ page }) => {
  await installFixture(page, 'admin', 'dark', { profileStatus: 403 })
  await page.goto('/properties')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByText('Test Apartment')).toHaveCount(0)
})

test('expired API session returns to login without property rows', async ({ page }) => {
  await installFixture(page, 'admin', 'dark', { failProperties: true, propertyFailureStatus: 401 })
  await page.goto('/properties')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByText('Test Apartment')).toHaveCount(0)
})

test('CRM queues open a customer journey and record a follow-up', async ({ page }) => {
  await installFixture(page, 'admin', 'dark')
  const person = {
    id: 76, full_name: 'Test Customer', role: 'user', source: 'Search', intent: 'rent',
    searches: 5, likes: 0, views: 7, visits: 0, bookings: 0, callback_points: 20, visit_points: 0, like_points: 0, inactivity_points: 0, onboarding_points: 0,
    stage: 'New', city: 'Delhi', score: 20, callbacks: 1, is_active: true, matches: 1,
    created_at: '2026-01-01T00:00:00Z', last_active: '2026-01-02T00:00:00Z',
  }
  await page.route('**/api/v1/users/76', route => route.fulfill({ json: person }))
  await page.route('**/api/v1/customers/directory**', route => route.fulfill({ json: [person] }))
  await page.route('**/api/v1/customers/profile/76', route => route.fulfill({ json: { person, touches: [], tasks: [], picks: [], actions: [] } }))
  await page.route('**/api/v1/customers/actions', route => route.fulfill({ json: { processed: 1 } }))
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', {name:'Customer activity'})).toBeVisible()
  await expect(page.getByRole('link',{name:'Customer CRM'}).first()).toBeVisible()
  mkdirSync(screenshotDir, { recursive: true })
  await page.screenshot({ path: screenshotDir + '/customer-overview.png' })
  await page.getByText('High intent · unassigned').click()
  await expect(page).toHaveURL(/queue=Priority/)
  for (const name of ['Select page', 'Select Test Customer']) {
    const checkbox = page.getByRole('checkbox', {name, exact: true})
    await checkbox.press('Space')
    await expect(checkbox).toBeFocused()
  }
  await page.getByRole('link', {name:'Test Customer'}).click()
  await expect(page.getByText('User 360°')).toBeVisible()
  await page.screenshot({ path: screenshotDir + '/customer-profile.png' })
  await page.getByRole('button', {name:'Actions',exact:true}).click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Action',{exact:true}).selectOption('Task')
  await modal.getByLabel('Task',{exact:true}).fill('Call back')
  await modal.locator('input[type=datetime-local]').fill('2030-01-05T10:30')
  await modal.getByLabel('Reason').fill('Callback requested')
  await modal.getByRole('checkbox').check()
  const request = page.waitForRequest('**/api/v1/customers/actions')
  await modal.getByRole('button',{name:/confirm schedule/i}).click()
  const due = await page.evaluate(() => new Date('2030-01-05T10:30').toISOString())
  expect((await request).postDataJSON()).toMatchObject({kind:'Task',ids:[76],value:'Call back',reason:'Callback requested',due})
  await expect(modal).toBeHidden()
})

test('CRM does not request admin data for agents', async ({page}) => {
  await installFixture(page, 'agent', 'light')
  const requests: string[] = []
  page.on('request', req => { if(req.url().includes('/api/v1/customers/')) requests.push(req.url()) })
  await page.goto('/dashboard')
  await expect(page.getByRole('heading',{ name:'Agent Dashboard' })).toBeVisible()
  await expect(page.getByText('Customer CRM')).toHaveCount(0)
  await page.goto('/crm')
  await expect(page).not.toHaveURL(/\/crm$/)
  expect(requests).toEqual([])
})

for (const role of ['admin', 'agent'] as const) {
  test('Operations from recent signups to task creation for ' + role, async ({ page }) => {
    const mobile = role === 'agent'
    await page.setViewportSize({ width: mobile ? 390 : 1360, height: 920 })
    await installFixture(page, role, mobile ? 'light' : 'dark')
    const access = { role: mobile ? role : 'super_admin', modules: mobile ? [] : ['review', 'finance', 'team'] }
    const person = { id: 201, full_name: 'Anaya Sharma', agent: 'Agent Test', agent_id: 7, source: 'Search', intent: 'rent', city: 'Gurugram',
      stage: 'Qualified', score: 42, views: 14, searches: 9, onboarded: true, phone_verified: true,
      created_at: new Date().toISOString(), last_active: new Date().toISOString(), platform: 'web' }
    const listing = { id: 301, title: 'The Courtyard', locality: 'Sector 43', city: 'Gurugram',
      purpose: 'rent', base_price: 32000, created_at: person.created_at }
    await page.route('**/api/v1/operations/**', route => {
      const section = new URL(route.request().url()).pathname.split('/').pop()
      const items = section === 'people' ? [person] : section === 'properties' ? [listing] : []
      return route.fulfill({json: { access, items, agents: [], crm:['Note'], rules:{sla_hours:24},
        at:person.created_at, products:['Ghar'], ...(section==='summary'?{totals:{pending:12,overdue:3,callbacks:4,visits:5,listings:1,accounts:1}}:{}), ...(section==='journey'?{person, matches:[listing],milestones:[],history:[],interests:[]}:{}),
      }})
    })
    await page.route('**/api/v1/operations', route => route.fulfill({json:{id:88}}))
    await page.goto('/dashboard')
    await expect(page.getByText('The Courtyard').first()).toBeVisible()
    mkdirSync(screenshotDir, { recursive: true })
    await page.screenshot({path:screenshotDir+'/recent-'+role+'.png'})
    await page.getByRole('heading',{name:'Recent users'}).locator('..').getByText('View all').click()
    await expect(page.getByText('42 points', {exact:false}).first()).toBeVisible()
    await expect(page.getByRole('link',{name:'Finance',exact:true})).toHaveCount(mobile ? 0 : 1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    mkdirSync(screenshotDir,{recursive:true})
    await page.screenshot({path:screenshotDir+'/operations-'+role+'.png'})
    await page.getByText('Anaya Sharma').click()
    await expect(page.getByText('Suggested properties',{exact:false})).toBeVisible()
    await page.getByRole('button',{name:'Create task'}).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Title').fill('Arrange showing')
    await dialog.getByLabel('Reason').fill('Requested viewing')
    const submitted = page.waitForRequest('**/api/v1/operations')
    await dialog.getByText('Confirm').click()
    expect((await submitted).postDataJSON()).toMatchObject({action:'Create',customer:201,title:'Arrange showing',reason:'Requested viewing'})
    await expect(dialog).toBeHidden()
  })
}
