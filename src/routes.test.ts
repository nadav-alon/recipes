import { describe, expect, it, vi } from 'vitest'
import { recipes } from 'data-platform'
import { catalogueReturnHref, cookRecipeHref, editRecipeHref, HOME_HREF, NEW_RECIPE_HREF, parseRoute, recipeHref } from './routes.ts'

const asRecipeId = recipes.recipeId

describe('routes', () => {
  it('gives each screen its own URL and reads it back', () => {
    expect(parseRoute(HOME_HREF)).toEqual({ screen: 'home' })
    expect(parseRoute(NEW_RECIPE_HREF)).toEqual({ screen: 'new-recipe' })
    expect(parseRoute(recipeHref(asRecipeId('r1')))).toEqual({ screen: 'recipe', id: asRecipeId('r1') })
    expect(parseRoute(editRecipeHref(asRecipeId('r1')))).toEqual({ screen: 'edit-recipe', id: asRecipeId('r1') })
    expect(parseRoute(cookRecipeHref(asRecipeId('r1')))).toEqual({ screen: 'cook', id: asRecipeId('r1') })
  })

  it('reads the return URL from the Catalogue back as a Recipe and an Ingredient position and name', () => {
    expect(parseRoute(catalogueReturnHref(asRecipeId('a b'), 2, 'Sea/salt'))).toEqual({ screen: 'catalogue-return', id: asRecipeId('a b'), ingredientIndex: 2, name: 'Sea/salt' })
    for (const hash of ['#/recipes/r1/ingredients', '#/recipes/r1/ingredients/x', '#/recipes/r1/ingredients/-1', '#/recipes/r1/ingredients/1', '#/recipes/r1/ingredients/1/x/y', '#/recipes/r1/ingredients/1/%E0%A4%A']) {
      expect(parseRoute(hash)).toEqual({ screen: 'home' })
    }
  })

  it('reads an id back as it was written', () => {
    expect(parseRoute(recipeHref(asRecipeId('a b/c')))).toEqual({ screen: 'recipe', id: asRecipeId('a b/c') })
  })

  it('treats an empty or unknown hash as Home', () => {
    for (const hash of ['', '#', '#/', '#/nope', '#/recipes', '#/recipes/', '#/recipes/r1/x', '#/recipes/%E0%A4%A']) {
      expect(parseRoute(hash)).toEqual({ screen: 'home' })
    }
  })

  it('does not count replacing the current entry as a screen to go back to, but counts navigating', async () => {
    vi.resetModules()
    const fresh = await import('./routes.ts')
    expect(fresh.canGoBack()).toBe(false)
    fresh.navigateInPlace(NEW_RECIPE_HREF)
    expect(fresh.canGoBack()).toBe(false)
    fresh.navigate(HOME_HREF)
    expect(fresh.canGoBack()).toBe(true)
    history.replaceState(null, '', location.pathname)
  })
})
