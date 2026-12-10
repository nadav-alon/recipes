import { fireEvent, render, screen, within } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import type { core, recipes } from 'data-platform'
import type { ItemsById } from '../recipes/makeability.ts'
import { CookMode } from './CookMode.tsx'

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
  return render(<CookMode recipe={r} items={items} backHref="#/" />)
}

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
