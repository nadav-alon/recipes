import type { core, recipes } from 'data-platform'

/** The part of a Catalogue Item that decides whether an Ingredient linked to it is Missing, and what to call it. */
export type ItemView = Pick<core.Item, 'name' | 'state' | 'deletedAt'>

export type ItemsById = ReadonlyMap<core.ItemId, ItemView>

/** Orders titles the same on every device. */
export const titleOrder = new Intl.Collator('en')

export type MissingReason = 'unlinked' | 'item out' | 'item soft-deleted'

export type IngredientStatus =
  | { kind: 'at home', runningLow: boolean }
  | { kind: 'assumed' }
  | { kind: 'bought' }
  | { kind: 'missing', reason: MissingReason }

/**
 * Classifies one Ingredient against the Catalogue's Items. A link to an id absent from `items`
 * is treated as soft-deleted: the Catalogue no longer has that Item. An Unlinked Ingredient that is
 * `bought` (see `isBought`) is Bought, not Missing.
 */
export function classifyIngredient(
  ingredient: recipes.Ingredient,
  items: ItemsById,
  bought: boolean,
): IngredientStatus {
  if (ingredient.assumed) return { kind: 'assumed' }
  if (ingredient.itemId === undefined) {
    return bought ? { kind: 'bought' } : { kind: 'missing', reason: 'unlinked' }
  }
  const item = items.get(ingredient.itemId)
  if (item === undefined || item.deletedAt !== undefined) {
    return { kind: 'missing', reason: 'item soft-deleted' }
  }
  if (item.state === 'out') return { kind: 'missing', reason: 'item out' }
  if (item.state === 'running low') return { kind: 'at home', runningLow: true }
  return { kind: 'at home', runningLow: false }
}

/** An absent `wanted` means the Recipe is not Wanted. */
export function isWanted(recipe: Pick<recipes.Recipe, 'wanted'>): boolean {
  return recipe.wanted === true
}

/**
 * Whether the Recipe's Ingredient named `name` is Bought: marked in the Recipe's `boughtIngredients`,
 * which counts only while the Recipe is Wanted.
 */
export function isBought(recipe: Pick<recipes.Recipe, 'wanted' | 'boughtIngredients'>, name: string): boolean {
  return isWanted(recipe) && recipe.boughtIngredients?.[name] === true
}

export type Makeability = 'makeable' | 'almost makeable' | 'neither'

export interface RecipeMakeability {
  /** One status per Ingredient, in the Recipe's order. */
  ingredients: IngredientStatus[]
  makeability: Makeability
  /** How many Ingredients are Missing. */
  missing: number
  /** The Missing Ingredients, in the Recipe's order, each with why it is Missing. */
  missingIngredients: { ingredient: recipes.Ingredient; reason: MissingReason }[]
}

/** The most Missing Ingredients a Recipe can have and still be Almost makeable. */
const ALMOST_MAKEABLE_MAX_MISSING = 2

export function classifyRecipe(recipe: recipes.Recipe, items: ItemsById): RecipeMakeability {
  const statuses = recipe.ingredients.map((ingredient) => classifyIngredient(ingredient, items, isBought(recipe, ingredient.name)))
  const missingIngredients = recipe.ingredients.flatMap((ingredient, i) => {
    const status = statuses[i]
    return status?.kind === 'missing' ? [{ ingredient, reason: status.reason }] : []
  })
  const missing = missingIngredients.length
  const makeability =
    missing === 0 ? 'makeable' : missing <= ALMOST_MAKEABLE_MAX_MISSING ? 'almost makeable' : 'neither'
  return { ingredients: statuses, makeability, missing, missingIngredients }
}

/**
 * The name of the Item a Linked Ingredient points at, when it differs from the Ingredient's own
 * (compared trimmed, case-insensitively); undefined otherwise, including for an Unlinked Ingredient
 * and for an Item the Catalogue no longer has.
 */
export function differingItemName(ingredient: recipes.Ingredient, items: ItemsById): string | undefined {
  if (ingredient.itemId === undefined) return undefined
  const item = items.get(ingredient.itemId)
  if (item === undefined || item.deletedAt !== undefined) return undefined
  const itemName = item.name.trim()
  return itemName.toLowerCase() === ingredient.name.trim().toLowerCase() ? undefined : itemName
}

/**
 * How a screen names an Ingredient: its own name, followed by "(Item: …)" when it is linked to an
 * Item the Catalogue names differently. One convention for every screen that shows a live linked
 * Item; a soft-deleted one is not covered (Home words it as "(Item deleted)").
 */
export function ingredientLabel(ingredient: recipes.Ingredient, items: ItemsById): string {
  const itemName = differingItemName(ingredient, items)
  const name = ingredient.name.trim()
  return itemName === undefined ? name : `${name} (Item: ${itemName})`
}
