import { classifyRecipe, titleOrder, type ItemsById, type RecipeMakeability } from '../recipes/makeability.ts'
import type { RecipeEntry } from '../recipes/recipe-store.ts'

export interface ClassifiedEntry {
  readonly entry: RecipeEntry
  readonly classification: RecipeMakeability
}

export interface HomeSections {
  /** Makeable Recipes, by title. */
  makeable: ClassifiedEntry[]
  /** Almost makeable Recipes, fewest Missing first, then by title. */
  almostMakeable: ClassifiedEntry[]
  /** Every Recipe in neither group, by title. */
  other: ClassifiedEntry[]
}

/** Whether `query` is a real search: anything but blank. The one place that rule lives. */
export function isSearching(query: string): boolean {
  return query.trim() !== ''
}

/** Whether no section holds a Recipe. */
export function isEmpty(sections: HomeSections): boolean {
  return Object.values(sections).every((list) => list.length === 0)
}

/** Whether the Recipe's title or any Ingredient's display name contains `query`, ignoring case. Blank matches everything. */
function matchesSearch(entry: RecipeEntry, query: string): boolean {
  if (!isSearching(query)) return true
  const needle = query.trim().toLowerCase()
  const { title, ingredients } = entry.recipe
  return [title, ...ingredients.map((i) => i.name)].some((text) => text.toLowerCase().includes(needle))
}

/**
 * Splits the live Recipes into the home screen's three sections; each Recipe lands in exactly one.
 * A non-blank `query` keeps only the Recipes that {@link matchesSearch}.
 */
export function homeSections(entries: readonly RecipeEntry[], items: ItemsById, query = ''): HomeSections {
  const byTitle = (a: ClassifiedEntry, b: ClassifiedEntry) => titleOrder.compare(a.entry.recipe.title, b.entry.recipe.title)
  const classified = entries.filter((entry) => matchesSearch(entry, query)).map((entry) => ({ entry, classification: classifyRecipe(entry.recipe, items) }))
  const group = (makeability: RecipeMakeability['makeability']) =>
    classified.filter((c) => c.classification.makeability === makeability)
  return {
    makeable: group('makeable').sort(byTitle),
    almostMakeable: group('almost makeable').sort(
      (a, b) => a.classification.missing - b.classification.missing || byTitle(a, b),
    ),
    other: group('neither').sort(byTitle),
  }
}
