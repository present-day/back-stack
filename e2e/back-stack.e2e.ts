import { expect, type Page, test } from '@playwright/test'

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Sheet' })
const details = (page: Page) => page.getByRole('dialog', { name: 'Details' })
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const routerPops = (page: Page) => page.getByLabel('Router pops')
/** Open overlays the current history entry records. */
const depth = (page: Page) => page.evaluate(() => window.overlayDepth())
const press = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click()

/**
 * Back, without waiting for it: Chromium lets the page cancel the step when
 * there are unsaved changes, and then goBack never settles.
 */
function pressBack(page: Page) {
  page.goBack().catch(() => {})
}

/** Home, reached from another page, so leaving it with Back shows. */
async function openHome(page: Page) {
  await page.goto('/start')
  await press(page, 'Go home')
  await expect(heading(page)).toHaveText('Home')
}

async function openSheet(page: Page) {
  await press(page, 'Open sheet')
  await expect(sheet(page)).toBeVisible()
  await expect.poll(() => depth(page)).toBe(1)
}

test('Back closes the sheet and stays on the page', async ({ page }) => {
  await openHome(page)
  await openSheet(page)
  await page.goBack()
  await expect(sheet(page)).toBeHidden()
  await expect(heading(page)).toHaveText('Home')
  await expect(routerPops(page)).toHaveText('1')
})

test('a sheet closed by its button leaves no entry, and the router sees nothing', async ({
  page,
}) => {
  await openHome(page)
  await openSheet(page)
  await press(page, 'Close Sheet')
  await expect(sheet(page)).toBeHidden()
  await expect.poll(() => depth(page)).toBe(0)
  await expect(routerPops(page)).toHaveText('0')
  await page.goBack()
  await expect(heading(page)).toHaveText('Start')
})

test('stacked sheets close one at a time, top first', async ({ page }) => {
  await openHome(page)
  await openSheet(page)
  await press(page, 'Open details')
  await expect(details(page)).toBeVisible()
  await expect.poll(() => depth(page)).toBe(2)

  await page.goBack()
  await expect(details(page)).toBeHidden()
  await expect(sheet(page)).toBeVisible()
  await page.goBack()
  await expect(sheet(page)).toBeHidden()
  await expect(heading(page)).toHaveText('Home')
  await page.goBack()
  await expect(heading(page)).toHaveText('Start')
})

test('closing the top sheet by its button keeps the one under it open', async ({
  page,
}) => {
  await openHome(page)
  await openSheet(page)
  await press(page, 'Open details')
  await press(page, 'Close Details')
  await expect(details(page)).toBeHidden()
  await expect.poll(() => depth(page)).toBe(1)
  await expect(sheet(page)).toBeVisible()
  await page.goBack()
  await expect(sheet(page)).toBeHidden()
  await expect(heading(page)).toHaveText('Home')
})

test('Back asks before closing a sheet with unsaved changes', async ({
  page,
}) => {
  await openHome(page)
  await openSheet(page)
  await page.getByLabel('Unsaved changes').check()
  const prompt = page.getByRole('alertdialog', { name: 'Discard changes?' })

  pressBack(page)
  await expect(prompt).toBeVisible()
  await expect(sheet(page)).toBeVisible()
  await press(page, 'Keep editing')
  await expect(prompt).toBeHidden()
  pressBack(page)
  await expect(prompt).toBeVisible()
  await expect(sheet(page)).toBeVisible()
  await expect(heading(page)).toHaveText('Home')

  await press(page, 'Discard')
  await expect(sheet(page)).toBeHidden()
  await expect(heading(page)).toHaveText('Home')
  await page.goBack()
  await expect(heading(page)).toHaveText('Start')
})

test('one Back returns from a page that a link in the sheet opened', async ({
  page,
}) => {
  await openHome(page)
  await openSheet(page)
  await press(page, 'Go to the other page')
  await expect(heading(page)).toHaveText('Other')

  await page.goBack()
  await expect(heading(page)).toHaveText('Home')
  await expect(sheet(page)).toBeHidden()
  await page.goBack()
  await expect(heading(page)).toHaveText('Start')
})

test('a sheet that closes because the app is navigating does not undo it', async ({
  page,
}) => {
  await openHome(page)
  await openSheet(page)
  await press(page, 'Close and go to the other page')
  await expect(heading(page)).toHaveText('Other')
  // Long enough for a stray step back to have landed.
  await page.waitForTimeout(300)
  await expect(heading(page)).toHaveText('Other')

  await page.goBack()
  await expect(heading(page)).toHaveText('Home')
  await expect(sheet(page)).toBeHidden()
})

test('after a reload with a sheet open, one Back leaves the page', async ({
  page,
}) => {
  await openHome(page)
  await openSheet(page)
  await page.reload()
  await expect(heading(page)).toHaveText('Home')
  await expect(sheet(page)).toBeHidden()
  await page.goBack()
  await expect(heading(page)).toHaveText('Start')
})

test('Forward after Back closed a sheet stays on the page', async ({
  page,
}) => {
  await openHome(page)
  await openSheet(page)
  await page.goBack()
  await expect(sheet(page)).toBeHidden()
  await page.goForward()
  // Long enough for the step off the entry no sheet owns.
  await page.waitForTimeout(300)
  await expect.poll(() => depth(page)).toBe(0)
  await expect(heading(page)).toHaveText('Home')
  await expect(sheet(page)).toBeHidden()
})

// Filters is rendered after the first sheet and Sort before it, so the new
// sheet's entry is pushed after the old one's step back is asked for, or before.
for (const name of ['Filters', 'Sort']) {
  test(`one tap that closes a sheet and opens ${name} leaves it open, and Back closes it`, async ({
    page,
  }) => {
    await openHome(page)
    await openSheet(page)
    await press(page, `Switch to ${name.toLowerCase()}`)
    const next = page.getByRole('dialog', { name })
    await expect(sheet(page)).toBeHidden()
    // Long enough for the first sheet's step back to have landed.
    await page.waitForTimeout(300)
    await expect(next).toBeVisible()

    await page.goBack()
    await expect(next).toBeHidden()
    await page.waitForTimeout(300)
    await expect(heading(page)).toHaveText('Home')
    await page.goBack()
    await expect(heading(page)).toHaveText('Start')
  })

  test(`${name}, opened by the tap that closed a sheet, leaves no entry when its button closes it`, async ({
    page,
  }) => {
    await openHome(page)
    await openSheet(page)
    await press(page, `Switch to ${name.toLowerCase()}`)
    const next = page.getByRole('dialog', { name })
    await page.waitForTimeout(300)
    await expect(next).toBeVisible()
    await expect.poll(() => depth(page)).toBe(1)

    await press(page, `Close ${name}`)
    await expect(next).toBeHidden()
    await expect.poll(() => depth(page)).toBe(0)
    await page.goBack()
    await expect(heading(page)).toHaveText('Start')
  })

  test(`${name} stays open when the sheet under it closes, and leaves no entry behind`, async ({
    page,
  }) => {
    await openHome(page)
    await openSheet(page)
    await press(page, `Open ${name.toLowerCase()} too`)
    const over = page.getByRole('dialog', { name })
    await expect.poll(() => depth(page)).toBe(2)

    await press(page, 'Close the sheet under')
    await expect.poll(() => depth(page)).toBe(1)
    await page.waitForTimeout(300)
    await expect(over).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(1)

    await press(page, `Close ${name}`)
    await expect.poll(() => depth(page)).toBe(0)
    await page.goBack()
    await expect(heading(page)).toHaveText('Start')
  })

  test(`a sheet and ${name} over it, closed by one tap, leave no entries`, async ({
    page,
  }) => {
    await openHome(page)
    await openSheet(page)
    await press(page, `Open ${name.toLowerCase()} too`)
    await expect(page.getByRole('dialog', { name })).toBeVisible()
    await expect.poll(() => depth(page)).toBe(2)

    await press(page, 'Close everything')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect.poll(() => depth(page)).toBe(0)
    await page.goBack()
    await expect(heading(page)).toHaveText('Start')
  })
}

test('a sheet opened and closed in quick succession leaves no entries', async ({
  page,
}) => {
  await openHome(page)
  const toggle = page.getByRole('button', { name: 'Toggle sheet' })
  // A task between clicks, so each one commits before the next: faster than
  // the step back a close asks for can land.
  const depths = await toggle.evaluate(async (button: HTMLButtonElement) => {
    const seen: number[] = []
    for (let i = 0; i < 6; i++) {
      button.click()
      await new Promise((resolve) => setTimeout(resolve))
      seen.push(window.overlayDepth())
    }
    return seen
  })
  expect(Math.max(...depths)).toBeGreaterThan(0)
  await expect(sheet(page)).toBeHidden()
  await expect.poll(() => depth(page)).toBe(0)
  await page.goBack()
  await expect(heading(page)).toHaveText('Start')
})

test('stacked sheets closed one task apart leave no entries', async ({
  page,
}) => {
  await openHome(page)
  await press(page, 'Open sort too')
  await expect.poll(() => depth(page)).toBe(1)
  await press(page, 'Open sheet')
  await expect.poll(() => depth(page)).toBe(2)
  await page.evaluate(async () => {
    const click = (name: string) =>
      [...document.querySelectorAll('button')]
        .find((button) => button.textContent === name)
        ?.click()
    click('Close the sheet under')
    // Queued before React steps back, so it runs before WebKit starts the step.
    await new Promise((resolve) => setTimeout(resolve))
    click('Close Sort')
  })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(() => depth(page)).toBe(0)
  await page.goBack()
  await expect(heading(page)).toHaveText('Start')
})

test('a panel that mounts as another unmounts stays open and leaves no entry behind', async ({
  page,
}) => {
  await openHome(page)
  await press(page, 'Open panel A')
  await expect.poll(() => depth(page)).toBe(1)
  await press(page, 'Swap to panel B')
  const panel = page.getByRole('dialog', { name: 'Panel B' })
  await page.waitForTimeout(300)
  await expect(panel).toBeVisible()
  await expect.poll(() => depth(page)).toBe(1)

  await press(page, 'Close Panel B')
  await expect(panel).toBeHidden()
  await expect.poll(() => depth(page)).toBe(0)
  await page.goBack()
  await expect(heading(page)).toHaveText('Start')
})
