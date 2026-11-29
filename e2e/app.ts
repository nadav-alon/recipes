import type { Page } from '@playwright/test'

/** Opens the app on `hash` and signs in as the Household owner the local scenario seeds, through the Auth emulator's popup. */
export async function openSignedIn(page: Page, hash = '#/'): Promise<void> {
  await page.goto(`./${hash}`)
  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: /google/i }).click()
  // Firebase Auth hears the popup's result through a hidden iframe it adds on the click; a result sent before that iframe has loaded is lost.
  const handler = await (await page.locator('iframe').first().elementHandle())!.contentFrame()
  await handler!.waitForLoadState('load')
  const signIn = await popup
  await signIn.waitForLoadState('load')
  await signIn.locator('.js-reuse-account').click()
  await page.getByRole('button', { name: /google/i }).waitFor({ state: 'detached' })
}

/** The history entry the page is on, as the hash the app routes by. */
export const hashOf = (page: Page): string => new URL(page.url()).hash
