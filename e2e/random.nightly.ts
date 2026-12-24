import { expect, type Page, test } from '@playwright/test'
import { atRest, finding, random, randomSeeds } from './helpers'

/**
 * Clicks each named button from the page, `gap` ms apart. Returns the names,
 * marking a button that an earlier click took away.
 */
const press = (page: Page, names: string[], gap: number) =>
  page.evaluate(
    async ([names, gap]) => {
      const pressed: string[] = []
      for (const [index, name] of names.entries()) {
        if (index) await new Promise((resolve) => setTimeout(resolve, gap))
        const button = [...document.querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === name,
        )
        button?.click()
        pressed.push(button ? name : `${name} (gone)`)
      }
      return pressed
    },
    [names, gap] as const,
  )

const read = (page: Page) =>
  page.evaluate(() => ({
    heading: document.querySelector('h1')?.textContent,
    open: document.querySelectorAll('[role=dialog]').length,
    depth: window.overlayDepth(),
    buttons: [...document.querySelectorAll('button')]
      .map((button) => button.textContent?.trim() ?? '')
      .filter((name) => !/other page/i.test(name)),
    closers: [...document.querySelectorAll('[role=dialog] button')]
      .map((button) => button.textContent?.trim() ?? '')
      .filter((name) => name.startsWith('Close ')),
  }))

/** What is wrong with the page at rest, if anything. */
function wrong({ heading, open, depth }: Awaited<ReturnType<typeof read>>) {
  if (heading !== 'Home') return `on the page "${heading}"`
  if (open !== depth) return `${open} open, but ${depth} history entries`
  return null
}

for (const seed of randomSeeds()) {
  test(`random use, seed ${seed}`, async ({ page }, { project }) => {
    const { below, pick } = random(seed)
    const log: string[] = []
    const rest = { calm: 3, every: 50, reads: 30 }

    const found = await finding(async () => {
      await page.goto('/start')
      await page.getByRole('button', { name: 'Go home' }).click()

      for (let step = 0; step < 12; step++) {
        const { open, buttons } = await read(page)
        const back = below(10) < 3 && open > 0
        if (back) {
          log.push('Back')
          await page.evaluate(() => history.back())
        } else {
          const names = Array.from({ length: below(3) === 0 ? 2 : 1 }, () =>
            pick(buttons),
          )
          const gap = pick([0, 0, 5, 30])
          log.push((await press(page, names, gap)).join(`, ${gap}ms, `))
        }
        if (below(4) === 0 && step < 11) {
          log.push('no wait')
          await page.waitForTimeout(below(20))
          if (!back) continue
        }
        const found = await atRest(
          page,
          async () => wrong(await read(page)),
          rest,
        )
        if (found) return found
      }

      log.push('Close everything')
      await press(page, ['Close everything'], 0)
      for (let closes = 0; closes < 8; closes++) {
        const { closers } = await read(page)
        if (!closers[0]) break
        await press(page, [closers[0]], 0)
        await page.waitForTimeout(120)
      }
      const left = await atRest(
        page,
        async () => {
          const { open, depth } = await read(page)
          return open || depth ? `${open} open and ${depth} entries left` : null
        },
        rest,
      )
      if (left) return left

      log.push('Back')
      // Deferred: this Back leaves the page, and a call still running when
      // the page goes is reported as an error.
      await page.evaluate(() => {
        setTimeout(() => history.back(), 0)
      })
      return atRest(
        page,
        async () => {
          // Not `read`: the page may be between documents, where it throws.
          const heading = await page
            .locator('h1')
            .textContent({ timeout: 1000 })
            .catch(() => null)
          return heading === 'Start' ? null : `Back stayed on "${heading}"`
        },
        rest,
      )
    })
    expect(
      found,
      `random use failed: seed ${seed} in ${project.name} ended ${found}: ${log.join(', ')}`,
    ).toBeNull()
  })
}
