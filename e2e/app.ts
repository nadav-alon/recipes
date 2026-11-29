import type { Page } from '@playwright/test'

/** Opens the app on `hash` and signs in as the Household owner the local scenario seeds, through the Auth emulator's popup. */
export async function openSignedIn(page: Page, hash = '#/'): Promise<void> {
  await page.goto(`./${hash}`)
  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: /google/i }).click()
  await (await popup).locator('.js-reuse-account').click()
  await page.getByRole('heading', { name: /recipes/i }).first().waitFor()
}

/** The history entry the page is on, as the hash the app routes by. */
export const hashOf = (page: Page): string => new URL(page.url()).hash
