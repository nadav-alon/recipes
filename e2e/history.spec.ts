import { expect, test } from '@playwright/test'
import { hashOf, openSignedIn } from './app.ts'

test('Back from Edit with unsaved changes shows the leave guard and stays', async ({ page }) => {
  await openSignedIn(page)
  await page.getByRole('link', { name: 'Pasta pomodoro' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  expect(hashOf(page)).toBe('#/recipes/pasta-pomodoro/edit')

  await page.getByLabel('Title').fill('Pasta pomodoro, changed')
  await expect.poll(() => page.evaluate(() => history.state?.leaveGuard)).toBeDefined()
  await page.goBack()

  await expect(page.getByRole('dialog')).toBeVisible()
  expect(hashOf(page)).toBe('#/recipes/pasta-pomodoro/edit')

  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(hashOf(page)).toBe('#/recipes/pasta-pomodoro/edit')
  await expect(page.getByLabel('Title')).toHaveValue('Pasta pomodoro, changed')
})
