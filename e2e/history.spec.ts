import { expect, test } from '@playwright/test'
import { openSignedIn } from './app.ts'

test('Back from Edit with unsaved changes shows the leave guard and stays', async ({ page }) => {
  await openSignedIn(page)
  await page.getByRole('link', { name: 'Pasta pomodoro' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page).toHaveURL(/#\/recipes\/pasta-pomodoro\/edit$/)

  await page.getByLabel('Title').fill('Pasta pomodoro, changed')
  await expect.poll(() => page.evaluate(() => history.state?.leaveGuard)).toBeDefined()
  await page.goBack()

  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page).toHaveURL(/#\/recipes\/pasta-pomodoro\/edit$/)

  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page).toHaveURL(/#\/recipes\/pasta-pomodoro\/edit$/)
  await expect(page.getByLabel('Title')).toHaveValue('Pasta pomodoro, changed')
})

test('Back after the Catalogue-return link lands on the Recipe once', async ({ page }) => {
  await openSignedIn(page, '#/recipes/egg-fried-rice')
  // The Catalogue is another app; a page of this origin that is not the app stands in for it.
  await page.goto('./manifest.webmanifest')
  // The local kit keeps the sign-in in memory, so coming back to the app asks for it again.
  // It returns with the Item the Catalogue added for the Recipe's Unlinked Ingredient, so the link branch runs.
  await openSignedIn(page, '?itemId=pasta#/recipes/egg-fried-rice/ingredients/2/Scallions')
  await expect(page.getByRole('heading', { name: 'Egg fried rice' })).toBeVisible()
  await expect(page).toHaveURL(/#\/recipes\/egg-fried-rice$/)
  await expect(page.getByText('Scallions linked to')).toBeVisible()
  // The blank page the tab opened on, the Recipe, the Catalogue's stand-in, and the Recipe the link returned to.
  expect(await page.evaluate(() => history.length)).toBe(4)

  await page.goBack()
  await expect(page).toHaveURL(/\/manifest\.webmanifest$/)
})

test('replaceRoutes leaves no extra history entry', async ({ page }) => {
  await openSignedIn(page)
  await page.getByRole('link', { name: 'Shakshuka' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page).toHaveURL(/#\/recipes\/shakshuka\/edit$/)

  await page.getByRole('button', { name: 'Delete Recipe' }).click()
  await expect(page.getByRole('link', { name: 'Pasta pomodoro' })).toBeVisible()
  await expect(page).toHaveURL(/#\/$/)

  // Home replaced the Recipe and its editor, so Back is the Home the Recipe was opened from, and then the blank page the tab opened on.
  await page.goBack()
  await expect(page).toHaveURL(/#\/$/)
  await page.goBack()
  await expect(page).toHaveURL('about:blank')
})
