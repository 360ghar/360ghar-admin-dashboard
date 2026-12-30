import { expect, test, type BrowserContext } from '@playwright/test'

const accountId = '00000000-0000-4000-8000-000000000042'

/** Open the login page and enter a correct code for an account that has no password yet. */
async function reachPasswordStep(context: BrowserContext) {
  const saved: string[] = []
  let signOuts = 0
  const user = { id: accountId, aud: 'authenticated', role: 'authenticated', email: 'staff@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  await context.route('https://test.supabase.co/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith('/logout')) signOuts += 1
    if (path.endsWith('/user') && request.method() === 'PUT') saved.push((request.postDataJSON() as { password: string }).password)
    const body = path.endsWith('/verify')
      ? { access_token: 'code-access', refresh_token: 'code-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user }
      : path.endsWith('/user') ? user : {}
    await route.fulfill({ json: body })
  })
  await context.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    await route.fulfill({
      json: path.endsWith('/auth/identifier-status')
        ? { exists: true, verified: true, has_password: false, channel: 'email', next_step: 'otp' }
        : path.endsWith('/users/profile')
          ? { id: 42, supabase_user_id: accountId, role: 'admin', full_name: 'Admin Test', is_active: true, is_verified: true, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
          : { items: [], next_cursor: null, has_more: false, limit: 20, total: 0 },
    })
  })

  const page = await context.newPage()
  await page.goto('/login')
  await page.getByRole('textbox').fill('staff@example.com')
  await page.getByRole('button', { name: /continue/i }).click()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')
  await page.getByRole('button', { name: /verify/i }).click()
  await expect(page.locator('input[type="password"]')).toHaveCount(2)
  return { page, saved, signOuts: () => signOuts }
}

const storedSession = () => localStorage.getItem('sb-test-auth-token')

test('a second tab does not end the new-password step of the first', async ({ context }) => {
  const { page, saved, signOuts } = await reachPasswordStep(context)
  const second = await context.newPage()
  await second.goto('/dashboard')
  await expect(second).toHaveURL(/\/login/)
  await expect(second.getByRole('textbox')).toBeVisible()
  expect(signOuts()).toBe(0)

  for (const input of await page.locator('input[type="password"]').all()) await input.fill('Password1')
  await page.locator('form button[type="submit"]').click()
  await expect(page).toHaveURL(/\/dashboard/)
  expect(saved).toEqual(['Password1'])
  expect(await second.evaluate(storedSession)).not.toBeNull()
})

test('a code session ends when its tab is reloaded or closed on the new-password step', async ({ context }) => {
  const first = await reachPasswordStep(context)
  await first.page.reload()
  await expect.poll(() => first.page.evaluate(storedSession)).toBeNull()
  await expect(first.page).toHaveURL(/\/login/)
  await first.page.close()

  const next = await reachPasswordStep(context)
  const second = await context.newPage()
  await second.goto('/dashboard')
  await expect(second).toHaveURL(/\/login/)
  expect(await second.evaluate(storedSession)).not.toBeNull()
  await next.page.close()
  await expect.poll(() => second.evaluate(storedSession)).toBeNull()
})
