import { describe, expect, it } from 'vitest'
import { core, recipes } from 'data-platform'
import { homeSections } from './home-sections.ts'
import type { RecipeEntry } from '../recipes/recipe-store.ts'
import type { ItemsById } from '../recipes/makeability.ts'

const items: ItemsById = new Map([
  [core.itemId('flour'), { state: 'enough' }],
  [core.itemId('eggs'), { state: 'out' }],
])

const entry = (id: string, title: string, ingredientItems: (string | undefined)[]): RecipeEntry => ({
  id: recipes.recipeId(id),
  recipe: {
    title,
    ingredients: ingredientItems.map((item, i) => ({ name: `i${i}`, ...(item ? { itemId: core.itemId(item) } : {}) })),
    steps: ['cook'],
  } as RecipeEntry['recipe'],
})

describe('homeSections', () => {
  const sections = homeSections(
    [
      entry('1', 'Zucchini bake', ['flour']),
      entry('2', 'Bread', ['flour']),
      entry('3', 'Omelette', ['eggs', 'flour']),
      entry('4', 'Crepes', ['eggs', undefined]),
      entry('5', 'Cake', ['eggs', undefined, 'eggs']),
      entry('6', 'Aioli', ['eggs', undefined, 'eggs']),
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
  const recipe = (id: string, title: string, names: string[]): RecipeEntry => ({
    id: recipes.recipeId(id),
    recipe: { title, ingredients: names.map((name) => ({ name })), steps: ['cook'] } as RecipeEntry['recipe'],
  })
  const entries = [recipe('1', 'Pancakes', ['Flour', 'Milk']), recipe('2', 'Salad', ['Lettuce']), recipe('3', 'Flatbread', [])]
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
