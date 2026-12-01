import { expect } from 'vitest'

/** Asserts the element is household-ui's AlertBanner, in the given tone when one is named; the only place that knows its class names. */
export function expectAlertBanner(element: HTMLElement, tone?: 'advisory' | 'urgent'): void {
  expect(element).toHaveClass('ui-alert-banner')
  if (tone !== undefined) expect(element).toHaveClass(`ui-alert-banner--${tone}`)
}
