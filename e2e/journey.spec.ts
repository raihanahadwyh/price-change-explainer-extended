// The main journey through the real pages: first-run setup -> supplier submits -> item manager approves
// -> procurement sees the product re-costed and the explanation. Plus server-side access checks.
import { test, expect, type Page } from '@playwright/test'

const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
let demoPassword = ''

async function signIn(page: Page, email: string, password: string) {
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test.describe.serial('main journey', () => {
  test('first-run setup with the sample data', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/setup$/)
    await page.getByLabel('OpenAI API key').fill('sk-e2e-not-a-real-key-000')
    await page.getByRole('button', { name: 'Test key' }).click()
    await expect(page.getByText('Test mode')).toBeVisible()
    await page.getByRole('button', { name: 'Use sample data' }).click()
    await page.getByLabel('Name').fill('Ada Admin')
    await page.getByLabel('Email').fill('admin@example.com')
    await page.getByLabel(/^Password/).fill('Admin-pass-2026')
    await page.getByRole('button', { name: 'Save and start' }).click()
    await expect(page.getByRole('heading', { name: 'Setup complete' })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText(/reproduces SAP for 32 of 32 items/)).toBeVisible()
    demoPassword = (await page.locator('code').first().textContent())!.trim()
  })

  test('a supplier submits a new price with its reason', async ({ page }) => {
    await signIn(page, 'supplier1@demo.example', demoPassword)
    await expect(page.getByRole('heading', { name: 'My prices' })).toBeVisible()
    // the form refuses a missing reason in the page
    await page.getByLabel('Item', { exact: true }).selectOption({ index: 1 })
    await page.getByLabel('New price', { exact: true }).fill('99.9999')
    await page.getByRole('button', { name: 'Submit price' }).click()
    await expect(page.getByText(/Give the reason/)).toBeVisible()
    // a real submission: 10% above the current price
    const current = await page.getByText(/^Current price:/).textContent()
    const price = (Number(current!.match(/Current price: ([\d.]+)/)![1]) * 1.1).toFixed(4)
    await page.getByLabel('New price', { exact: true }).fill(price)
    await page.getByLabel(/^Reason for the change/).fill('Aluminium ingot price up since June')
    await page.getByRole('button', { name: 'Submit price' }).click()
    await expect(page.getByRole('status')).toContainText('Submitted')
    await expect(page.getByRole('cell', { name: 'Aluminium ingot price up since June' })).toBeVisible()
  })

  test('the server refuses what a supplier may not do, even when called directly', async ({ page }) => {
    await signIn(page, 'supplier1@demo.example', demoPassword)
    await expect(page.getByRole('heading', { name: 'My prices' })).toBeVisible()
    for (const path of ['/api/manager/submissions', '/api/procurement/products', '/api/admin/users']) {
      expect((await page.request.get(path)).status(), path).toBe(403)
    }
    const other = await page.request.post('/api/supplier/submissions', { data: { materialId: '000000000000100040', price: '1', currency: 'MYR', priceUnit: 1, effectiveDate: today, reason: 'not my item' } })
    expect([400, 403]).toContain(other.status())
    // a different supplier does not see supplier 1's submission
    await signIn(page, 'supplier2@demo.example', demoPassword)
    await expect(page.getByText('You have not submitted any prices yet.')).toBeVisible()
  })

  test('the item manager checks the reason and approves; the export file is made', async ({ page }) => {
    await signIn(page, 'manager@demo.example', demoPassword)
    await expect(page.getByRole('heading', { name: 'Approvals' })).toBeVisible()
    await expect(page.getByText('Aluminium ingot price up since June')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled()
    await page.getByLabel("I have checked the supplier's reason").check()
    await page.getByRole('button', { name: 'Approve', exact: true }).click()
    await expect(page.getByText('Nothing here.')).toBeVisible()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export new approved prices' }).click()
    expect((await download).suggestedFilename()).toMatch(/^SAP-\d{14}\.csv$/)
  })

  test('procurement sees the re-costed product and the explanation, traced to the submission', async ({ page }) => {
    await signIn(page, 'procurement@demo.example', demoPassword)
    await expect(page.getByRole('heading', { name: /Why did this product/ })).toBeVisible()
    await expect(page.getByText(/re-costing reproduces it/)).toBeVisible()
    const options = await page.getByLabel('Product', { exact: true }).locator('option').allTextContents()
    let found = false
    for (const o of options) {
      await page.getByLabel('Product', { exact: true }).selectOption({ label: o })
      await page.waitForTimeout(400)
      if (await page.getByRole('button', { name: 'Explain the change' }).isEnabled()) { found = true; break }
    }
    expect(found).toBe(true)
    await page.getByRole('button', { name: 'Explain the change' }).click()
    await expect(page.locator('blockquote', { hasText: 'Aluminium ingot price up since June' })).toBeVisible({ timeout: 35_000 })
    await expect(page.getByText(/Submission S\d+ · submitted/)).toBeVisible()
  })
})
