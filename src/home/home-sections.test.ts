import { describe, expect, it } from 'vitest'
import { core, recipes } from 'data-platform'
import { homeSections } from './home-sections.ts'
import type { RecipeEntry } from '../recipes/recipe-store.ts'
import type { ItemsById } from '../recipes/makeability.ts'

const items: ItemsById = new Map([
  [core.itemId('flour'), { name: 'flour', state: 'enough' }],
  [core.itemId('eggs'), { name: 'eggs', state: 'out' }],
])

/** An Ingredient is a bare name, or a name with the Item it is stocked as. */
type IngredientSpec = string | { name: string; item?: string | undefined }

const entry = (id: string, title: string, ingredients: IngredientSpec[]): RecipeEntry => ({
  id: recipes.recipeId(id),
  recipe: {
    title,
    ingredients: ingredients.map((spec) => {
      const { name, item } = typeof spec === 'string' ? { name: spec, item: undefined } : spec
      return { name, ...(item ? { itemId: core.itemId(item) } : {}) }
    }),
    steps: ['cook'],
  } as RecipeEntry['recipe'],
})
const stocked = (...items: (string | undefined)[]): IngredientSpec[] => items.map((item, i) => ({ name: `i${i}`, item }))

describe('homeSections', () => {
  const sections = homeSections(
    [
      entry('1', 'Zucchini bake', stocked('flour')),
      entry('2', 'Bread', stocked('flour')),
      entry('3', 'Omelette', stocked('eggs', 'flour')),
      entry('4', 'Crepes', stocked('eggs', undefined)),
      entry('5', 'Cake', stocked('eggs', undefined, 'eggs')),
      entry('6', 'Aioli', stocked('eggs', undefined, 'eggs')),
    ],
    items,
  )
  const titles = (list: typeof sections.makeable) => list.map((c) => c.entry.recipe.title)

  it('lists Makeable Recipes by title', () => {
    expect(titles(sections.makeable)).toEqual(['Bread', 'Zucchini bake'])
  })

  it('ranks Almost makeable Recipes by how few are Missing, then title', () => {
    expect(titles(sections.almostMakeable)).toEqual(['Omelette', 'Crepes'])
  })

  it('lists every other Recipe by title', () => {
    expect(titles(sections.other)).toEqual(['Aioli', 'Cake'])
  })
})

describe('homeSections search', () => {
  const entries = [entry('1', 'Pancakes', ['Flour', 'Milk']), entry('2', 'Salad', ['Lettuce']), entry('3', 'Flatbread', [])]
  const found = (query: string) =>
    Object.values(homeSections(entries, items, query))
      .flat()
      .map((c) => c.entry.recipe.title)
      .sort()

  it('keeps Recipes whose title contains the text, ignoring case', () => {
    expect(found('SALAD')).toEqual(['Salad'])
  })

  it('keeps Recipes with an Ingredient name containing the text, ignoring case', () => {
    expect(found('mil')).toEqual(['Pancakes'])
  })

  it('keeps every Recipe for blank text', () => {
    expect(found('  ')).toEqual(['Flatbread', 'Pancakes', 'Salad'])
  })

  it('keeps nothing when no title or Ingredient name matches', () => {
    expect(found('zzz')).toEqual([])
  })
})
