import { collection, deleteField, doc, FieldPath, onSnapshot, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import { recipes, type core } from 'data-platform'
import { linkIngredientToItem, setRecipeWanted } from 'data-platform/client'

export type Recipe = recipes.Recipe
export type RecipeId = recipes.RecipeId
/** The Ingredient line a caller saw: its position in the Recipe and the name it had there. */
export type SeenIngredient = { readonly position: number; readonly name: string }

/** A live Recipe with the id it is stored under; the id never changes. */
export interface RecipeEntry {
  readonly id: RecipeId
  readonly recipe: Recipe
}

/** A Recipe refused because it does not match data-platform's schema; nothing was written. */
export class InvalidRecipeError extends Error {
  readonly issues: readonly string[]

  constructor(issues: readonly string[]) {
    super(`Invalid Recipe: ${issues.join('; ')}`)
    this.name = 'InvalidRecipeError'
    this.issues = issues
  }
}

/** An Ingredient link refused because the Recipe is gone or the line is no longer the Unlinked Ingredient the caller saw; nothing was written. */
export class IngredientNotLinkableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IngredientNotLinkableError'
  }
}

/**
 * The single port the screens use for Recipes. Only live Recipes are ever listed: a Soft-deleted
 * Recipe disappears from `watch` and comes back through `restore`.
 * A document that fails the schema is left out of `watch`, with a console warning naming its id and reasons.
 *
 * `update`, `softDelete` and `restore` resolve when the server acknowledges them. Offline, such a write
 * is applied to the local cache at once (`watch` shows it) but its promise stays pending until the
 * network returns, so a screen must not block navigation on awaiting it. `create` is the exception:
 * it resolves without waiting for the server.
 */
export interface RecipeStore {
  /**
   * Calls `onChange` with every live Recipe now and after each change, served from the cache while
   * offline. An empty list means there are none. `onError` is called when the watch fails, for
   * example when the rules deny the read because the user is not a Member; the watch has then ended.
   * Returns the function that stops watching.
   */
  watch(onChange: (entries: readonly RecipeEntry[]) => void, onError?: (error: Error) => void): () => void

  /**
   * Saves a new Recipe and resolves with its client-generated id as soon as the write is issued,
   * without waiting for the server. Anything issued afterwards, such as a new `watch`, sees the
   * Recipe. Rejects with `InvalidRecipeError` before any write. If the server later refuses the write,
   * the Recipe leaves `watch` and `onRefused`, if given, is called with the refusal.
   */
  create(recipe: Recipe, onRefused?: (error: Error) => void): Promise<RecipeId>

  /**
   * Replaces the Recipe stored under `id`; fields the schema knows that `recipe` lacks are removed. Whether the
   * Recipe is soft-deleted, whether it is Wanted, and which Ingredients are bought, are left as they were:
   * `wanted` is written by `setWanted`, `boughtIngredients` by `setIngredientBought` (data-platform) and cleared by
   * `setWanted(false)`, so a save from a stale copy cannot undo them. The one exception: when the saved first Ingredient is
   * linked to an Item or Assumed, its Bought mark is removed, because the rules refuse a bought mark on such an Ingredient.
   * Ingredients are replaced whole. Rejects with `InvalidRecipeError` before any write.
   */
  update(id: RecipeId, recipe: Recipe): Promise<void>

  /**
   * Links the Ingredient of the live Recipe `id` that the caller saw at `seen.position` under `seen.name` to the Item
   * `itemId`, writing only the Ingredients, and drops that name's Bought mark when no Unlinked Ingredient of that name
   * remains. Rejects with `IngredientNotLinkableError`, writing nothing, when the Recipe does not exist or is
   * soft-deleted, or when that position no longer holds an Unlinked, non-Assumed Ingredient of that name. Any other
   * rejection is a failed read or write.
   */
  linkIngredient(id: RecipeId, seen: SeenIngredient, itemId: core.ItemId): Promise<void>

  /** Sets `deletedAt` on the Recipe, which stops it being listed. The document is kept, never hard-deleted. */
  softDelete(id: RecipeId): Promise<void>

  /** Clears `deletedAt`, so the Recipe is listed again under the same id. */
  restore(id: RecipeId): Promise<void>

  /**
   * Sets the Recipe Wanted, or not Wanted; the mark is stored on the Recipe, so the whole Household
   * sees it. Marking it not Wanted also clears `boughtIngredients`. Rejects for a Recipe
   * that does not exist or is soft-deleted.
   */
  setWanted(id: RecipeId, wanted: boolean): Promise<void>
}

function issueReasons(issues: readonly { path: readonly PropertyKey[]; message: string }[]): string[] {
  return issues.map((i) => `${i.path.join('.') || 'recipe'}: ${i.message}`)
}

/** Checks `recipe` against data-platform's schema and returns it without `undefined` fields, which Firestore refuses. */
export function validatedRecipe(recipe: Recipe): Recipe {
  const result = recipes.recipeSchema.safeParse(recipe)
  if (!result.success) {
    throw new InvalidRecipeError(issueReasons(result.error.issues))
  }
  return withoutUndefined(result.data)
}

/** What a write carries: `recipe` checked against the schema, without `deletedAt`, which only softDelete and restore change. */
export function validatedFields(recipe: Recipe): Recipe {
  const { deletedAt: _ignored, ...fields } = validatedRecipe(recipe)
  return fields
}

/** Fields other writers own: `update` never writes or removes them. */
export const OTHER_WRITERS_FIELDS = ['deletedAt', 'wanted', 'boughtIngredients'] as const

/** What `update` carries: `recipe` without the fields other writers own, checked against the schema. Dropping them first keeps a stale copy that still carries them from being refused. */
export function validatedEditFields(recipe: Recipe): Recipe {
  const edited = Object.fromEntries(Object.entries(recipe).filter(([k]) => !(OTHER_WRITERS_FIELDS as readonly string[]).includes(k))) as Recipe
  return validatedFields(edited)
}

/** The first Ingredient's name when it is linked or Assumed, so the rules refuse a Bought mark under it; otherwise undefined. */
export function boughtMarkToPrune(fields: Recipe): string | undefined {
  const first = fields.ingredients[0]
  return first !== undefined && !recipes.isUnlinked(first) ? first.name : undefined
}

function withoutUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutUndefined) as T
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, withoutUndefined(v)]),
    ) as T
  }
  return value
}

/** Every field the schema knows, bar those other writers own (`deletedAt`, `wanted`, `boughtIngredients`), which `update` never writes or removes; it removes the rest a Recipe lacks. */
const SCHEMA_FIELDS = Object.keys(recipes.recipeSchema.shape).filter(
  (f) => !(OTHER_WRITERS_FIELDS as readonly string[]).includes(f),
)

const PLATFORM_LINK_REFUSAL = /^(No live Recipe |Recipe .* has no Ingredient |Ingredient \d+ of Recipe .* is (no longer |not unlinked$))/

export function firestoreRecipeStore(db: Firestore): RecipeStore {
  const recipesCollection = collection(db, recipes.RECIPES_COLLECTION)
  return {
    watch(onChange, onError) {
      return onSnapshot(
        recipesCollection,
        (snapshot) => {
          const entries: RecipeEntry[] = []
          for (const doc of snapshot.docs) {
            const parsed = recipes.recipeSchema.safeParse(doc.data({ serverTimestamps: 'estimate' }))
            if (!parsed.success) {
              console.warn(`Skipping invalid Recipe ${doc.id}: ${issueReasons(parsed.error.issues).join('; ')}`)
              continue
            }
            const recipe = parsed.data
            if (recipe.deletedAt === undefined) entries.push({ id: recipes.recipeId(doc.id), recipe })
          }
          onChange(entries)
        },
        onError,
      )
    },

    async create(recipe, onRefused) {
      const ref = doc(recipesCollection)
      const write = setDoc(ref, validatedFields(recipe))
      // The id is generated here, so it is known once the local write is applied; a write the server
      // later refuses is rolled back out of the cache and the Recipe leaves `watch`.
      write.catch((error: Error) => onRefused?.(error))
      return recipes.recipeId(ref.id)
    },

    async update(id, recipe) {
      const fields = validatedEditFields(recipe)
      const removed = Object.fromEntries(SCHEMA_FIELDS.filter((f) => !(f in fields)).map((f) => [f, deleteField()]))
      const pruned = boughtMarkToPrune(fields)
      // Field-path form: an Ingredient name may contain dots, which a plain key would read as nesting.
      const pairs: [string | FieldPath, unknown][] = [...Object.entries({ ...fields, ...removed })]
      if (pruned !== undefined) pairs.push([new FieldPath('boughtIngredients', pruned), deleteField()])
      const [[first, firstValue], ...rest] = pairs as [[string | FieldPath, unknown], ...[string | FieldPath, unknown][]]
      await updateDoc(doc(recipesCollection, id), first, firstValue, ...rest.flat())
    },

    async linkIngredient(id, seen, itemId) {
      try {
        await linkIngredientToItem(db, id, seen, itemId)
      } catch (error) {
        // The platform's refusals are plain Errors with these messages (it exports no error type); a schema-parse
        // failure, a Firestore error (it carries a `code`) or a bug is a failed read or write, not a refusal.
        if (error instanceof Error && !('code' in error) && PLATFORM_LINK_REFUSAL.test(error.message)) {
          throw new IngredientNotLinkableError(error.message)
        }
        throw error
      }
    },

    async softDelete(id) {
      await updateDoc(doc(recipesCollection, id), { deletedAt: serverTimestamp() })
    },

    async restore(id) {
      await updateDoc(doc(recipesCollection, id), { deletedAt: deleteField() })
    },

    async setWanted(id, wanted) {
      await setRecipeWanted(db, id, wanted)
    },
  }
}
