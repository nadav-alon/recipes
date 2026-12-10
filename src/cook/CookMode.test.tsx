import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recipes, type core } from 'data-platform'
import type { ItemsById } from '../recipes/makeability.ts'
import { CookMode } from './CookMode.tsx'

const rid = recipes.recipeId('r1')
const items: ItemsById = new Map([['eggs' as core.ItemId, { name: 'eggs', state: 'out' }]])

function recipe(fields: Partial<recipes.Recipe> = {}): recipes.Recipe {
  return {
    title: 'Pancakes',
    ingredients: [{ name: 'Flour', quantity: 200, unit: 'g' }, { name: 'Eggs', itemId: 'eggs' as core.ItemId }],
    prepSteps: ['Sift the flour'],
    steps: ['Whisk', 'Fry'],
    ...fields,
  }
}

const onSetWanted = vi.fn(async (_wanted: boolean) => {})

function cook(r = recipe()) {
  return render(<CookMode recipeId={rid} recipe={r} items={items} backHref="#/" onSetWanted={onSetWanted} />)
}

beforeEach(() => {
  localStorage.clear()
  onSetWanted.mockClear()
})

const stepper = () => screen.getByRole('group', { name: 'Stage' })

describe('CookMode stages', () => {
  it('opens on Gather, listing the Ingredients with their Catalogue flags and no actions', () => {
    cook()
    expect(within(stepper()).getByRole('button', { name: 'Gather', pressed: true })).toBeInTheDocument()
    expect(screen.getByText('Flour')).toBeInTheDocument()
    expect(screen.getByText('200 g')).toBeInTheDocument()
    expect(screen.getByText('Out')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /actually out|not out|add to catalogue/i })).toBeNull()
  })

  it('walks Gather, Prep and Cook with Next, and Next is gone on the last stage', () => {
    cook()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Sift the flour')).toBeInTheDocument()
    expect(within(stepper()).getByRole('button', { name: 'Prep', pressed: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Whisk')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
  })

  it('opens any stage from the stepper', () => {
    cook()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    expect(screen.getByText('Fry')).toBeInTheDocument()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Gather' }))
    expect(screen.getByText('Flour')).toBeInTheDocument()
  })

  it('skips a stage with nothing in it', () => {
    cook(recipe({ prepSteps: [] }))
    expect(within(stepper()).queryByRole('button', { name: 'Prep' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Whisk')).toBeInTheDocument()
  })
})

describe('CookMode Start over and Done', () => {
  const tickSomething = () => {
    fireEvent.click(screen.getByRole('checkbox', { name: /Flour/ }))
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Whisk' }))
  }

  it('Start over clears the ticks and goes back to Gather', () => {
    cook()
    tickSomething()
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }))
    expect(within(stepper()).getByRole('button', { name: 'Gather', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Flour/ })).not.toBeChecked()
    expect(localStorage.length).toBe(0)
  })

  it('offers Done at the bottom of the Cook stage only, and Done clears the ticks and returns to the Recipe', () => {
    cook()
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull()
    tickSomething()
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(localStorage.length).toBe(0)
    expect(location.hash).toBe('#/')
  })

  it('Done on a Wanted Recipe un-Wants it', async () => {
    cook(recipe({ wanted: true }))
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onSetWanted).toHaveBeenCalledWith(false)
    await waitFor(() => expect(location.hash).toBe('#/'))
  })

  it('Done keeps the ticks, stays and says so when the un-Want write fails', async () => {
    onSetWanted.mockRejectedValueOnce(new Error('offline'))
    cook(recipe({ wanted: true }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Flour/ }))
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    location.hash = '#/cook'
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByText('offline')).toBeInTheDocument()
    expect(location.hash).toBe('#/cook')
    expect(localStorage.length).toBe(1)
  })

  it('Done on a Recipe that is not Wanted only clears the ticks', () => {
    cook()
    tickSomething()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onSetWanted).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })

  it('offers Done with nothing ticked', () => {
    cook()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
  })
})

describe('CookMode screen wake lock', () => {
  afterEach(() => {
    delete (navigator as { wakeLock?: unknown }).wakeLock
  })

  it('requests the wake lock while open, releases it on close, and shows no note', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async (_type: string) => ({ released: false, release }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    const { unmount } = cook()
    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'))
    expect(screen.queryByText(/screen may sleep/)).toBeNull()
    unmount()
    expect(release).toHaveBeenCalled()
  })

  it('still works, with a note, where the browser has no wake lock', () => {
    cook()
    expect(screen.getByText('Your screen may sleep while you cook.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument()
  })
})

describe('CookMode ticks', () => {
  it('ticks Ingredients and steps, and keeps them across closing and reopening', () => {
    const first = cook()
    fireEvent.click(screen.getByRole('checkbox', { name: /Flour/ }))
    expect(screen.getByRole('checkbox', { name: /Flour/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Eggs/ })).not.toBeChecked()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Whisk' }))
    first.unmount()
    cook()
    expect(screen.getByRole('checkbox', { name: /Flour/ })).toBeChecked()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    expect(screen.getByRole('checkbox', { name: 'Whisk' })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Whisk' }))
    expect(screen.getByRole('checkbox', { name: 'Whisk' })).not.toBeChecked()
  })

  it('opens at the first unticked item when ticks were saved', () => {
    const first = cook()
    fireEvent.click(screen.getByRole('checkbox', { name: /Flour/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Eggs/ }))
    first.unmount()
    cook()
    expect(within(stepper()).getByRole('button', { name: 'Prep', pressed: true })).toBeInTheDocument()
  })

  it('highlights the first unticked step', () => {
    cook()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    const current = () => document.querySelector('[aria-current="step"]')
    expect(current()).toHaveTextContent('Whisk')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Whisk' }))
    expect(current()).toHaveTextContent('Fry')
  })

  it('scrolls the first unticked step into view', () => {
    const scrolled: string[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.textContent ?? '')
    }
    cook()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Cook' }))
    expect(scrolled.at(-1)).toBe('Whisk')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Whisk' }))
    expect(scrolled.at(-1)).toBe('Fry')
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  })

  it('highlights and scrolls to the first unticked Ingredient in Gather', () => {
    const scrolled: string[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.textContent ?? '')
    }
    const first = cook()
    fireEvent.click(screen.getByRole('checkbox', { name: /Flour/ }))
    first.unmount()
    scrolled.length = 0
    cook()
    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Eggs')
    expect(scrolled.at(-1)).toContain('Eggs')
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  })

  it('forgets ticks when the Recipe was edited', () => {
    const first = cook()
    fireEvent.click(screen.getByRole('checkbox', { name: /Flour/ }))
    first.unmount()
    cook(recipe({ prepSteps: ['Sift the flour twice'] }))
    expect(screen.getByRole('checkbox', { name: /Flour/ })).not.toBeChecked()
  })
})
