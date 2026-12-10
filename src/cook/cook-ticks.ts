import type { recipes } from 'data-platform'
import type { RecipeId } from '../recipes/recipe-store.ts'

/** The three stages of cook mode, in the order a Recipe is walked. */
export type Stage = 'gather' | 'prep' | 'cook'

/** What is ticked in each stage, as positions (from 0) in the Recipe's Ingredients, Prep Steps and Steps. */
export type Ticks = Readonly<Record<Stage, readonly number[]>>

export const NO_TICKS: Ticks = { gather: [], prep: [], cook: [] }

/** What a Recipe's ticks are kept under, on this phone. */
const storageKey = (id: RecipeId) => `recipes:cook:${id}`

/**
 * What the ticks are about: the words of the Ingredients and steps. The ticks are positions, so any edit to
 * these makes them meaningless, and a Recipe whose fingerprint differs from the one they were saved with has none.
 * Linking an Ingredient to an Item changes no words and keeps them.
 */
function fingerprint(recipe: recipes.Recipe): string {
  const ingredients = recipe.ingredients.map(({ name, quantity, unit, prepNote }) => [name, quantity, unit, prepNote])
  return JSON.stringify([ingredients, recipe.prepSteps, recipe.steps])
}

export const hasTicks = (ticks: Ticks) => ticks.gather.length + ticks.prep.length + ticks.cook.length > 0

function isPositions(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((entry) => Number.isInteger(entry) && entry >= 0)
}

/** The Recipe's saved ticks; none when nothing is saved, the Recipe was edited since (its saved ticks are dropped), or the saved value is unreadable. */
export function readTicks(id: RecipeId, recipe: recipes.Recipe): Ticks {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(id)) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return NO_TICKS
    const { fingerprint: savedFor, ticks } = saved as { fingerprint?: unknown; ticks?: Partial<Record<Stage, unknown>> }
    if (savedFor !== fingerprint(recipe)) {
      // An edit made them meaningless; editing the words back must not bring them back.
      localStorage.removeItem(storageKey(id))
      return NO_TICKS
    }
    if (ticks === undefined) return NO_TICKS
    const { gather, prep, cook } = ticks
    return isPositions(gather) && isPositions(prep) && isPositions(cook) ? { gather, prep, cook } : NO_TICKS
  } catch {
    return NO_TICKS
  }
}

/** Keeps the Recipe's ticks on this phone; ticks not kept (no storage, or it is full) are still ticks until cook mode closes. */
export function writeTicks(id: RecipeId, recipe: recipes.Recipe, ticks: Ticks): void {
  try {
    if (hasTicks(ticks)) localStorage.setItem(storageKey(id), JSON.stringify({ fingerprint: fingerprint(recipe), ticks }))
    else localStorage.removeItem(storageKey(id))
  } catch {
    // Storage is unavailable; the ticks live in memory only.
  }
}

/** Where the Recipe's cook mode opens: the first unticked item of the first stage that has one, else the first stage. */
export function resumeStage(recipe: recipes.Recipe, stages: readonly Stage[], ticks: Ticks): Stage {
  const sizes: Record<Stage, number> = { gather: recipe.ingredients.length, prep: recipe.prepSteps.length, cook: recipe.steps.length }
  return stages.find((stage) => ticks[stage].length < sizes[stage]) ?? stages[stages.length - 1]!
}
