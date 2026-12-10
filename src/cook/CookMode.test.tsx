import { fireEvent, render, screen, within } from '@testing-library/preact'
import { beforeEach, describe, expect, it } from 'vitest'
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

function cook(r = recipe()) {
  return render(<CookMode recipeId={rid} recipe={r} items={items} backHref="#/" />)
}

beforeEach(() => localStorage.clear())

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

  it('forgets ticks when the Recipe was edited', () => {
    const first = cook()
    fireEvent.click(screen.getByRole('checkbox', { name: /Flour/ }))
    first.unmount()
    cook(recipe({ prepSteps: ['Sift the flour twice'] }))
    expect(screen.getByRole('checkbox', { name: /Flour/ })).not.toBeChecked()
  })
})
