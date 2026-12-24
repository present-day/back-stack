import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { demoPort } from './playwright.config'

const DEMO = `http://127.0.0.1:${demoPort}/`

const open = async (page: Page) => {
  // A page to fall back to, so leaving the demo is visible.
  await page.goto('/')
  await page.goto(DEMO)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

const sheet = (page: Page, name: string) => page.getByRole('dialog', { name })

test('Back closes the sheet and stays on the demo', async ({ page }) => {
  await open(page)
  await expect(page.getByText('Leave this page')).toBeVisible()
  await page.getByRole('button', { name: 'Open a sheet' }).click()
  await expect(sheet(page, 'A sheet')).toBeVisible()
  await expect(page.getByText('Close it', { exact: true })).toBeAttached()
  await page.goBack()
  await expect(sheet(page, 'A sheet')).toBeHidden()
  await expect(page).toHaveURL(DEMO)
  await expect(page.getByText('Back closed the sheet')).toBeVisible()
  await expect(page.getByText('Leave this page')).toBeVisible()
})

test('Back closes the top sheet only', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Open a sheet' }).click()
  await page.getByRole('button', { name: 'Open another on top' }).click()
  await expect(sheet(page, 'A second sheet')).toBeVisible()
  await page.goBack()
  await expect(sheet(page, 'A second sheet')).toBeHidden()
  await expect(sheet(page, 'A sheet')).toBeVisible()
  await page.goBack()
  await expect(sheet(page, 'A sheet')).toBeHidden()
  await expect(page).toHaveURL(DEMO)
})

test('a sheet closed by its button leaves no Back step behind', async ({
  page,
}) => {
  await open(page)
  await page.getByRole('button', { name: 'Open a sheet' }).click()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(sheet(page, 'A sheet')).toBeHidden()
  await page.goBack()
  await expect(page).not.toHaveURL(DEMO)
})

test('the form asks before Back closes it with changes', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Open a form' }).click()
  await page.getByLabel('Your name').fill('Ada')
  await page.goBack()
  await expect(sheet(page, 'Discard changes?')).toBeVisible()
  await expect(sheet(page, 'A form')).toBeVisible()
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect(sheet(page, 'A form')).toBeHidden()
  await expect(page).toHaveURL(DEMO)
  await page.goBack()
  await expect(page).not.toHaveURL(DEMO)
})

test('the demo has no accessibility violations', async ({ page }) => {
  await open(page)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.getByRole('button', { name: 'Open a sheet' }).click()
  await expect(sheet(page, 'A sheet')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
