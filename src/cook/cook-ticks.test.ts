import { beforeEach, describe, expect, it } from 'vitest'
import { recipes } from 'data-platform'
import { hasTicks, NO_TICKS, readTicks, resumeStage, writeTicks } from './cook-ticks.ts'

const id = recipes.recipeId('r1')
const recipe: recipes.Recipe = { title: 'Pancakes', ingredients: [{ name: 'Flour' }, { name: 'Eggs' }], prepSteps: ['Sift'], steps: ['Whisk', 'Fry'] }

beforeEach(() => localStorage.clear())

describe('cook ticks', () => {
  it('reads back what was written, per Recipe', () => {
    writeTicks(id, recipe, { gather: [1], prep: [], cook: [0] })
    expect(readTicks(id, recipe)).toEqual({ gather: [1], prep: [], cook: [0] })
    expect(readTicks(recipes.recipeId('r2'), recipe)).toEqual(NO_TICKS)
  })

  it('reads none once the Recipe has been edited', () => {
    writeTicks(id, recipe, { gather: [0], prep: [], cook: [] })
    expect(readTicks(id, { ...recipe, steps: ['Whisk', 'Flip'] })).toEqual(NO_TICKS)
  })

  it('does not bring ticks back when an edit is edited back', () => {
    writeTicks(id, recipe, { gather: [0], prep: [], cook: [] })
    readTicks(id, { ...recipe, steps: ['Whisk', 'Flip'] })
    expect(readTicks(id, recipe)).toEqual(NO_TICKS)
  })

  it('keeps its ticks when an Ingredient is only linked to an Item', () => {
    writeTicks(id, recipe, { gather: [0], prep: [], cook: [] })
    const linked = { ...recipe, ingredients: [{ ...recipe.ingredients[0]!, itemId: 'flour' as never }, recipe.ingredients[1]!] }
    expect(readTicks(id, linked).gather).toEqual([0])
  })

  it('writing no ticks forgets them, and unreadable storage reads as none', () => {
    writeTicks(id, recipe, { gather: [0], prep: [], cook: [] })
    writeTicks(id, recipe, NO_TICKS)
    expect(localStorage.length).toBe(0)
    localStorage.setItem(`recipes:cook:${id}`, '{nope')
    expect(readTicks(id, recipe)).toEqual(NO_TICKS)
  })

  it('resumes at the first stage with something unticked', () => {
    const stages = ['gather', 'prep', 'cook'] as const
    expect(hasTicks(NO_TICKS)).toBe(false)
    expect(resumeStage(recipe, stages, NO_TICKS)).toBe('gather')
    expect(resumeStage(recipe, stages, { gather: [0, 1], prep: [], cook: [] })).toBe('prep')
    expect(resumeStage(recipe, stages, { gather: [0, 1], prep: [0], cook: [0] })).toBe('cook')
    expect(resumeStage(recipe, stages, { gather: [0, 1], prep: [0], cook: [0, 1] })).toBe('cook')
  })
})
