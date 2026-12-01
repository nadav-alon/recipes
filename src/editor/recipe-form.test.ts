import { describe, expect, it } from 'vitest'
import { core } from 'data-platform'
import { validatedRecipe, type Recipe } from '../recipes/recipe-store.ts'
import { draftOf, editedFields, emptyDraft, emptyIngredient, emptyStep, fieldId, fieldProblems, isClean, moved, recipeOf } from './recipe-form.ts'

/** A titled draft with one named Ingredient holding `quantity`. */
const draftWithQuantity = (quantity: string) => ({ ...emptyDraft(), title: 'Soup', ingredients: [{ ...emptyIngredient(), name: 'Salt', quantity }] })

const stew: Recipe = {
  title: 'Stew',
  ingredients: [
    { name: 'Beef', itemId: core.itemId('beef'), quantity: 500, unit: 'g', prepNote: 'cubed' },
    { name: 'Water', assumed: true },
  ],
  prepSteps: ['Cube the beef'],
  steps: ['Simmer'],
  servings: 4,
  sourceUrl: 'https://example.com/stew',
  notes: 'Better next day',
}

describe('fieldProblems', () => {
  const sourceUrlProblem = {
    message: 'Enter a full web address, such as https://example.com/soup.',
    field: fieldId.sourceUrl,
  }

  it('names the Source URL field when the URL is not a full web address, and accepts a blank or valid one', () => {
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup', sourceUrl: 'not a url' })).toEqual([sourceUrlProblem])
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup', sourceUrl: ' https://example.com/soup ' })).toEqual([])
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup', sourceUrl: '' })).toEqual([])
  })

  it.each(['javascript:alert(1)', 'data:text/html,x', 'mailto:a@b.c', 'https:example.com', 'http:/example.com'])(
    'names the Source URL field for the non-http(s) address %s',
    (sourceUrl) => {
      expect(fieldProblems({ ...emptyDraft(), title: 'Soup', sourceUrl })).toEqual([sourceUrlProblem])
    },
  )

  it('accepts an http address with surrounding whitespace', () => {
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup', sourceUrl: ' http://example.com ' })).toEqual([])
  })

  it('reports the Source URL as edited when it changes', () => {
    expect(editedFields(emptyDraft(), { ...emptyDraft(), sourceUrl: 'x' })).toEqual([fieldId.sourceUrl])
  })

  it('has none for a titled Recipe', () => {
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup' })).toEqual([])
  })

  it('says a title is missing, about the title field', () => {
    expect(fieldProblems(emptyDraft())).toEqual([{ message: 'Give the Recipe a title.', field: fieldId.title }])
  })

  it.each(['Infinity', '1e400', '0x10', '1e2', '-1', '0', 'abc', '1/0', '0/2', '1 0/2', '1/', '/2', '1/2/3', '1.5/2', '-1/2', '½½', '½1', '-½', '1/2½', '0½½', `${'9'.repeat(400)}½`])('rejects the quantity %s, about the quantity field', (quantity) => {
    const ingredient = { ...emptyIngredient(), name: 'Salt', quantity }
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup', ingredients: [ingredient] })).toEqual([
      { message: 'Enter a number or fraction above zero, e.g. 1 1/2.', field: fieldId.ingredient(ingredient, 'quantity') },
    ])
  })

  it.each(['2', '0.5', '12.25'])('accepts the quantity %s', (quantity) => {
    const draft = draftWithQuantity(quantity)
    expect(fieldProblems(draft)).toEqual([])
  })

  it.each(['1/2', '1 1/2', '3/4', '0 1/2'])('accepts the fractional quantity %s', (quantity) => {
    const draft = draftWithQuantity(quantity)
    expect(fieldProblems(draft)).toEqual([])
  })

  it.each(['½', '1½', '1 ½', '¾'])('accepts the vulgar-fraction quantity %s', (quantity) => {
    expect(fieldProblems(draftWithQuantity(quantity))).toEqual([])
  })

  it('asks for a quantity when a unit is set, about the quantity field', () => {
    const ingredient = { ...emptyIngredient(), name: 'Salt', unit: 'g' as const }
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup', ingredients: [ingredient] })).toEqual([
      { message: 'Enter a quantity, or clear the unit.', field: fieldId.ingredient(ingredient, 'quantity') },
    ])
  })

  it('reports nothing for a wholly empty Ingredient row', () => {
    const blank = { ...emptyIngredient(), name: '  ' }
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup', ingredients: [blank] })).toEqual([])
  })

  it.each([
    ['quantity', { quantity: '2' }],
    ['unit', { unit: 'g' as const }],
    ['prep note', { prepNote: 'diced' }],
    ['linked Item', { link: { kind: 'linked' as const, itemId: core.itemId('beef') } }],
    ['Assumed mark', { link: { kind: 'assumed' as const } }],
  ])('still needs a name when only the %s is filled', (_what, filled) => {
    const row = { ...emptyIngredient(), ...filled }
    expect(fieldProblems({ ...emptyDraft(), title: 'Soup', ingredients: [row] }).map((p) => p.message)).toContain('Name the Ingredient.')
    expect(recipeOf({ ...emptyDraft(), title: 'Soup', ingredients: [row] }).ingredients).toHaveLength(1)
  })

  it('names the field of each problem, in the order the fields appear on the form', () => {
    const ingredient = { ...emptyIngredient(), quantity: '-2' }
    const draft = { ...emptyDraft(), title: 'Soup', servings: '1.5', ingredients: [ingredient] }
    expect(fieldProblems(draft)).toEqual([
      { message: 'Enter a whole number above zero.', field: fieldId.servings },
      { message: 'Name the Ingredient.', field: fieldId.ingredient(ingredient, 'name') },
      { message: 'Enter a number or fraction above zero, e.g. 1 1/2.', field: fieldId.ingredient(ingredient, 'quantity') },
    ])
  })

  it('reports nothing for a blank Prep Step or Step', () => {
    const draft = { ...emptyDraft(), title: 'Soup', prepSteps: [emptyStep('')], steps: [emptyStep('  '), emptyStep('Boil')] }
    expect(fieldProblems(draft)).toEqual([])
  })
})

describe('recipeOf', () => {
  it('round-trips a Recipe through its draft, keeping links and Assumed marks', () => {
    expect(recipeOf(draftOf(stew), stew)).toEqual(stew)
  })

  it('builds a schema-valid Recipe from a new draft, leaving blank optionals out', () => {
    const recipe = recipeOf({ ...emptyDraft(), title: ' Soup ', ingredients: [{ ...emptyIngredient(), name: 'Salt' }] })
    expect(recipe).toEqual({ title: 'Soup', ingredients: [{ name: 'Salt' }], prepSteps: [], steps: [] })
    expect(() => validatedRecipe(recipe)).not.toThrow()
  })

  it('drops a wholly empty Ingredient row, keeping the others in order', () => {
    const recipe = recipeOf({
      ...emptyDraft(),
      title: 'Soup',
      ingredients: [{ ...emptyIngredient(), name: 'Salt' }, emptyIngredient(), { ...emptyIngredient(), name: 'Pepper' }],
    })
    expect(recipe.ingredients).toEqual([{ name: 'Salt' }, { name: 'Pepper' }])
  })

  it('drops blank Prep Steps and Steps, keeping the others trimmed and in order', () => {
    const draft = {
      ...emptyDraft(),
      title: 'Soup',
      prepSteps: [emptyStep(' Chop '), emptyStep('  '), emptyStep('Peel')],
      steps: [emptyStep('Boil'), emptyStep(''), emptyStep(' Serve '), emptyStep('\n')],
    }
    const recipe = recipeOf(draft)
    expect(recipe.prepSteps).toEqual(['Chop', 'Peel'])
    expect(recipe.steps).toEqual(['Boil', 'Serve'])
  })

  it('drops a cleared quantity, unit and prep note from an existing Ingredient', () => {
    const draft = draftOf(stew)
    Object.assign(draft.ingredients[0], { quantity: '', unit: '', prepNote: '' })
    expect(recipeOf(draft, stew).ingredients[0]).toEqual({ name: 'Beef', itemId: 'beef' })
  })
})

describe('recipeOf quantities', () => {
  it.each([
    ['1/2', 0.5],
    ['1 1/2', 1.5],
    ['3/4', 0.75],
    ['2.5', 2.5],
    ['½', 0.5],
    ['1½', 1.5],
    ['1 ¾', 1.75],
  ])('stores the quantity %s as %s', (quantity, stored) => {
    const draft = draftWithQuantity(quantity)
    expect(recipeOf(draft).ingredients[0].quantity).toBe(stored)
  })
})

describe('draftOf quantities', () => {
  it.each([
    [0.5, '1/2'],
    [1.5, '1 1/2'],
    [0.75, '3/4'],
    [0.125, '1/8'],
    [1 / 3, '1/3'],
    [1 + 1 / 3, '1 1/3'],
    [2 + 2 / 3, '2 2/3'],
    [10 + 1 / 3, '10 1/3'],
    [2, '2'],
    [2.2, '2.2'],
    [500, '500'],
  ])('shows the stored quantity %s as %s', (quantity, text) => {
    const recipe = { ...stew, ingredients: [{ name: 'Salt', quantity }] } as Recipe
    expect(draftOf(recipe).ingredients[0].quantity).toBe(text)
    expect(recipeOf(draftOf(recipe), recipe)).toEqual(recipe)
  })
})

describe('moved', () => {
  it('moves a row and ignores a move off either end', () => {
    expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moved(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(moved(['a', 'b', 'c'], 2, 3)).toEqual(['a', 'b', 'c'])
  })
})

describe('editedFields', () => {
  it('names the fields whose own value changed, and nothing for an untouched draft', () => {
    const ingredient = { ...emptyIngredient(), name: 'Salt' }
    const before = { ...emptyDraft(), ingredients: [ingredient] }
    expect(editedFields(before, before)).toEqual([])
    const after = { ...before, title: 'Soup', ingredients: [{ ...ingredient, quantity: '2', unit: 'g' as const }] }
    expect(editedFields(before, after)).toEqual([fieldId.title, fieldId.ingredient(ingredient, 'quantity')])
  })

  it('counts a unit change as an edit of the quantity field, which carries the unit refusal', () => {
    const ingredient = { ...emptyIngredient(), name: 'Salt', unit: 'g' as const }
    const before = { ...emptyDraft(), ingredients: [ingredient] }
    const after = { ...before, ingredients: [{ ...ingredient, unit: '' as const }] }
    expect(editedFields(before, after)).toEqual([fieldId.ingredient(ingredient, 'quantity')])
  })
})

describe('isClean', () => {
  it('counts an added blank Step as an edit, though the saved Recipe leaves it out', () => {
    const draft = draftOf(stew)
    draft.steps.push(emptyStep())
    expect(isClean(draft, stew)).toBe(false)
    expect(isClean(draftOf(recipeOf(draft, stew)), stew)).toBe(true)
  })
})
