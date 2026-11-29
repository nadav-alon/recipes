import { describe, expect, it, vi } from 'vitest'
import { core, recipes } from 'data-platform'
import { fakeRecipeStore } from './fake-recipe-store.ts'
import { IngredientNotLinkableError, InvalidRecipeError, type Recipe } from './recipe-store.ts'

const pancakes: Recipe = {
  title: 'Pancakes',
  ingredients: [{ name: 'Flour', itemId: core.itemId('flour') }],
  prepSteps: [],
  steps: ['Fry'],
}

describe('fakeRecipeStore', () => {
  it('starts with the Recipes it is given and tells watchers about each change', async () => {
    const store = fakeRecipeStore([{ id: recipes.recipeId('pancakes'), recipe: pancakes }])
    const onChange = vi.fn()
    store.watch(onChange)
    expect(onChange).toHaveBeenLastCalledWith([{ id: 'pancakes', recipe: pancakes }])

    const id = await store.create({ ...pancakes, title: 'Waffles' })
    expect(onChange.mock.lastCall?.[0].map((e: { id: string }) => e.id)).toEqual(['pancakes', id])

    await store.update(id, { ...pancakes, title: 'Thin waffles' })
    expect(onChange.mock.lastCall?.[0][1].recipe.title).toBe('Thin waffles')

    await store.softDelete(id)
    expect(onChange.mock.lastCall?.[0]).toHaveLength(1)

    await store.restore(id)
    expect(onChange.mock.lastCall?.[0]).toHaveLength(2)
  })

  it('leaves boughtIngredients and wanted as they were on update, whatever the saved copy carries', async () => {
    const id = recipes.recipeId('pancakes')
    const store = fakeRecipeStore([{ id, recipe: { ...pancakes, wanted: true, boughtIngredients: { Salt: true } } }])
    const onChange = vi.fn()
    store.watch(onChange)

    await store.update(id, { ...pancakes, title: 'Renamed', boughtIngredients: { Pepper: true } })
    expect(onChange.mock.lastCall?.[0][0].recipe).toEqual({
      ...pancakes,
      title: 'Renamed',
      wanted: true,
      boughtIngredients: { Salt: true },
    })

    await store.setWanted(id, false)
    await store.update(id, { ...pancakes, title: 'Again', boughtIngredients: { Salt: true } })
    expect(onChange.mock.lastCall?.[0][0].recipe).toEqual({ ...pancakes, title: 'Again' })
  })

  it('marks a Recipe Wanted, and clears boughtIngredients when it is marked not Wanted', async () => {
    const id = recipes.recipeId('pancakes')
    const store = fakeRecipeStore([{ id, recipe: { ...pancakes, boughtIngredients: { Salt: true } } }])
    const onChange = vi.fn()
    store.watch(onChange)

    await store.setWanted(id, true)
    expect(onChange.mock.lastCall?.[0][0].recipe.wanted).toBe(true)

    await store.setWanted(id, false)
    const recipe = onChange.mock.lastCall?.[0][0].recipe
    expect(recipe).not.toHaveProperty('wanted')
    expect(recipe).not.toHaveProperty('boughtIngredients')
  })

  it('refuses an invalid Recipe, as the real store does', async () => {
    const store = fakeRecipeStore()

    await expect(store.create({ ...pancakes, title: '' })).rejects.toBeInstanceOf(InvalidRecipeError)
  })

  describe('linkIngredient', () => {
    const id = recipes.recipeId('salty')
    const salty: Recipe = { ...pancakes, wanted: true, ingredients: [{ name: 'Flour', itemId: core.itemId('flour') }, { name: 'Salt' }, { name: 'Salt' }, { name: 'Pepper', assumed: true }], boughtIngredients: { Salt: true } }
    const read = (store: ReturnType<typeof fakeRecipeStore>) => {
      let recipe: Recipe | undefined
      store.watch((e) => (recipe = e[0]?.recipe))()
      return recipe
    }

    it('links the Ingredient at that position and keeps the Bought mark while another Unlinked one of that name remains', async () => {
      const store = fakeRecipeStore([{ id, recipe: salty }])
      await store.linkIngredient(id, { position: 1, name: 'Salt' }, core.itemId('salt'))
      expect(read(store)?.ingredients[1]).toEqual({ name: 'Salt', itemId: 'salt' })
      expect(read(store)?.boughtIngredients).toEqual({ Salt: true })
    })

    it('drops the Bought mark of a name that has no Unlinked Ingredient left', async () => {
      const store = fakeRecipeStore([{ id, recipe: { ...salty, ingredients: [{ name: 'Salt' }] } }])
      await store.linkIngredient(id, { position: 0, name: 'Salt' }, core.itemId('salt'))
      expect(read(store)?.boughtIngredients).toBeUndefined()
      expect(read(store)?.wanted).toBe(true)
    })

    it.each([
      ['linked', 0, 'Flour'],
      ['renamed', 1, 'Pepper'],
      ['Assumed', 3, 'Pepper'],
      ['missing', 5, 'Salt'],
    ])('refuses, writing nothing, when the line is %s', async (_what, position, name) => {
      const store = fakeRecipeStore([{ id, recipe: salty }])
      await expect(store.linkIngredient(id, { position, name }, core.itemId('x'))).rejects.toBeInstanceOf(IngredientNotLinkableError)
      expect(read(store)).toEqual(salty)
    })

    it('refuses an unknown or soft-deleted Recipe', async () => {
      const store = fakeRecipeStore([{ id, recipe: salty }])
      await expect(store.linkIngredient(recipes.recipeId('gone'), { position: 1, name: 'Salt' }, core.itemId('x'))).rejects.toBeInstanceOf(IngredientNotLinkableError)
      await store.softDelete(id)
      await expect(store.linkIngredient(id, { position: 1, name: 'Salt' }, core.itemId('x'))).rejects.toBeInstanceOf(IngredientNotLinkableError)
    })
  })

  it('refuses to soft-delete a Recipe that is already soft-deleted, as the rules do', async () => {
    const id = recipes.recipeId('pancakes')
    const store = fakeRecipeStore([{ id, recipe: pancakes }])
    await store.softDelete(id)

    await expect(store.softDelete(id)).rejects.toThrow('already soft-deleted')
  })

  it('reports a failed watch to onError and stops calling the watcher', async () => {
    const store = fakeRecipeStore()
    const onChange = vi.fn()
    const onError = vi.fn()
    store.watch(onChange, onError)
    const error = new Error('permission-denied')

    store.failWatches(error)
    await store.create(pancakes)

    expect(onError).toHaveBeenCalledWith(error)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('stops calling a watcher once it unsubscribes', async () => {
    const store = fakeRecipeStore()
    const onChange = vi.fn()
    store.watch(onChange)()

    await store.create(pancakes)

    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('refuses a create after it has resolved when told to: the Recipe leaves watch and onRefused is called', async () => {
    const store = fakeRecipeStore()
    store.refuseCreates(new Error('Permission denied'))
    const onChange = vi.fn()
    store.watch(onChange)
    const onRefused = vi.fn()

    const id = await store.create(pancakes, onRefused)
    expect(onChange.mock.lastCall?.[0].map((e: { id: string }) => e.id)).toEqual([id])

    await vi.waitFor(() => expect(onRefused).toHaveBeenCalledWith(new Error('Permission denied')))
    expect(onChange.mock.lastCall?.[0]).toEqual([])
  })
})
