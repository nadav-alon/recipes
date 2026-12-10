import type { recipes } from 'data-platform'
import { OUT_TEXT, RUNNING_LOW_TEXT, type FlagTone } from './FlagPill.tsx'
import type { IngredientStatus, MissingReason } from './makeability.ts'

const MISSING_REASON: Record<MissingReason, string> = {
  unlinked: 'Not in the Catalogue',
  'item out': OUT_TEXT,
  'item soft-deleted': 'Deleted in the Catalogue',
}

/** An Ingredient's flag: its words (for someone cooking) and its tone. */
export interface Flag {
  text: string
  tone: FlagTone
}

/** An Ingredient's flag; null when there is nothing to flag. */
export function flag(status: IngredientStatus): Flag | null {
  switch (status.kind) {
    case 'missing':
      return { text: MISSING_REASON[status.reason], tone: 'missing' }
    case 'assumed':
      return { text: 'Assumed', tone: 'assumed' }
    case 'bought':
      return { text: 'Bought', tone: 'bought' }
    case 'at home':
      return status.runningLow ? { text: RUNNING_LOW_TEXT, tone: 'running-low' } : null
  }
}

/** How each unit is written when `unitText` calls for the plural; abbreviations stay as they are. */
const PLURAL_UNIT: Record<recipes.IngredientUnit, string> = {
  g: 'g',
  kg: 'kg',
  ml: 'ml',
  l: 'l',
  tsp: 'tsp',
  tbsp: 'tbsp',
  cup: 'cups',
  piece: 'pieces',
}

/** The unit as written after `quantity`: singular for a quantity above 0 up to and including 1, plural otherwise; nothing without a quantity or a unit. */
function unitText(unit: recipes.IngredientUnit | undefined, quantity: number | undefined): string | undefined {
  if (unit === undefined || quantity === undefined) return undefined
  return quantity > 0 && quantity <= 1 ? unit : PLURAL_UNIT[unit]
}

/** The fraction characters a quantity's fractional part is written as. */
const FRACTION_CHARACTER: ReadonlyArray<{ readonly value: number; readonly character: string }> = [
  { value: 1 / 8, character: '⅛' },
  { value: 1 / 4, character: '¼' },
  { value: 1 / 3, character: '⅓' },
  { value: 3 / 8, character: '⅜' },
  { value: 1 / 2, character: '½' },
  { value: 5 / 8, character: '⅝' },
  { value: 2 / 3, character: '⅔' },
  { value: 3 / 4, character: '¾' },
  { value: 7 / 8, character: '⅞' },
]

/** Close enough to a fraction to be it: quantities like 1/3 are not exact in floating point. */
const FRACTION_TOLERANCE = 1e-6

/** A quantity as written: a common fraction as its character after any whole part ("1½"), any other number as is. */
function quantityText(quantity: number | undefined): string | undefined {
  if (quantity === undefined) return undefined
  if (quantity < 0) return String(quantity)
  const whole = Math.floor(quantity)
  const fraction = FRACTION_CHARACTER.find(({ value }) => Math.abs(quantity - whole - value) < FRACTION_TOLERANCE)
  if (fraction === undefined) return String(quantity)
  return `${whole === 0 ? '' : whole}${fraction.character}`
}

/** The parts that are present, joined for a row's text. */
function joinParts(parts: ReadonlyArray<string | number | null | undefined>, separator: string): string {
  return parts.filter((part) => part !== undefined && part !== null && part !== '').join(separator)
}

/** An Ingredient's quantity, unit and prep note as one line; empty when it has none. */
export function ingredientDetail(ingredient: recipes.Ingredient): string {
  const amount = joinParts([quantityText(ingredient.quantity), unitText(ingredient.unit, ingredient.quantity)], ' ')
  return joinParts([amount, ingredient.prepNote], ', ')
}
