import { expect, type Page } from '@playwright/test'

/**
 * Opens the app on `hash` and signs in as the Household owner the local scenario seeds, through the Auth emulator's popup.
 * The emulator's popup can report back before Firebase Auth is listening for it, and the sign-in is then silently lost,
 * so a sign-in that does not land is asked for again.
 */
export async function openSignedIn(page: Page, hash = '#/'): Promise<void> {
  await page.goto(`./${hash}`)
  const signInButton = page.getByRole('button', { name: /google/i })
  await expect(async () => {
    if (!(await signInButton.isVisible())) return
    const popup = page.waitForEvent('popup')
    await signInButton.click()
    const signIn = await popup
    await signIn.waitForLoadState('load')
    await signIn.locator('.js-reuse-account').click()
    await expect(signInButton).toBeHidden({ timeout: 4_000 })
  }).toPass({ timeout: 25_000 })
}

/** The history entry the page is on, as the hash the app routes by. */
export const hashOf = (page: Page): string => new URL(page.url()).hash
