import { recipes, type core } from 'data-platform'
import type { Recipe } from '../recipes/recipe-store.ts'

export type Ingredient = recipes.Ingredient
export type IngredientUnit = recipes.IngredientUnit

/** The fixed set of units an Ingredient's quantity can be measured in. */
export const UNITS = recipes.INGREDIENT_UNITS

/**
 * An Ingredient as typed into the form. `base` is the stored Ingredient it started from, so what the
 * form does not edit (unknown fields) survives a save. `link` is the link as edited.
 */
/** What an Ingredient is tied to: an Item, nothing, or Assumed (at home without an Item). Never both an Item and Assumed. */
export type IngredientLink =
  | { readonly kind: 'unlinked' }
  | { readonly kind: 'linked'; readonly itemId: core.ItemId }
  | { readonly kind: 'assumed' }

export interface IngredientDraft {
  readonly key: number
  readonly base: Ingredient | null
  link: IngredientLink
  name: string
  quantity: string
  unit: IngredientUnit | ''
  prepNote: string
}

/** A Prep Step or Step as typed into the form; `key` keeps its row stable while rows move. */
export interface StepDraft {
  readonly key: number
  text: string
}

/** A Recipe as typed into the form. Numbers stay text until saved so a half-typed value is not lost. */
export interface RecipeDraft {
  title: string
  servings: string
  sourceUrl: string
  notes: string
  ingredients: IngredientDraft[]
  prepSteps: StepDraft[]
  steps: StepDraft[]
}

let nextKey = 1
const newKey = (): number => nextKey++

export function emptyIngredient(): IngredientDraft {
  return { key: newKey(), base: null, link: UNLINKED, name: '', quantity: '', unit: '', prepNote: '' }
}

export function emptyStep(text = ''): StepDraft {
  return { key: newKey(), text }
}

/** The draft of a Recipe being created. */
export function emptyDraft(): RecipeDraft {
  return { title: '', servings: '', sourceUrl: '', notes: '', ingredients: [], prepSteps: [], steps: [] }
}

/** The draft of an existing Recipe. */
export function draftOf(recipe: Recipe): RecipeDraft {
  return {
    title: recipe.title,
    servings: recipe.servings === undefined ? '' : String(recipe.servings),
    sourceUrl: recipe.sourceUrl ?? '',
    notes: recipe.notes ?? '',
    ingredients: recipe.ingredients.map((base) => ({
      key: newKey(),
      base,
      link: linkOf(base),
      name: base.name,
      quantity: base.quantity === undefined ? '' : quantityText(base.quantity),
      unit: base.unit ?? '',
      prepNote: base.prepNote ?? '',
    })),
    prepSteps: recipe.prepSteps.map((text) => emptyStep(text)),
    steps: recipe.steps.map((text) => emptyStep(text)),
  }
}

/** Whether `draft` holds no edits to `recipe`, the Recipe it was drawn from; with no `recipe`, none to an empty draft. */
export function isClean(draft: RecipeDraft, recipe?: Recipe): boolean {
  const withoutKeys = (value: RecipeDraft) => JSON.stringify(value, (name, v) => (name === 'key' ? undefined : v))
  return withoutKeys(draft) === withoutKeys(recipe ? draftOf(recipe) : emptyDraft())
}

/** The vulgar-fraction characters a phone keyboard or pasted recipe produces, with their values. */
const VULGAR_FRACTIONS: Record<string, number> = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5,
  '⅙': 1 / 6, '⅚': 5 / 6, '⅐': 1 / 7, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅑': 1 / 9, '⅒': 1 / 10,
}

const VULGAR_FRACTION = new RegExp(`^(?:(?<whole>\\d+)\\s*)?(?<character>[${Object.keys(VULGAR_FRACTIONS).join('')}])$`)

const FRACTION_OR_MIXED_NUMBER = /^(?:(?<whole>\d+)\s+)?(?<numerator>\d+)\/(?<denominator>\d+)$/

/**
 * The number a quantity's text stands for: plain decimal text (no exponent, hex or `Infinity`), a
 * fraction (`1/2`) or a mixed number (`1 1/2`), or a vulgar-fraction character alone or after a whole number (`½`, `1½`). A fraction's numerator and denominator must both be above zero. Undefined unless that number is finite and above zero.
 */
function parseQuantity(text: string): number | undefined {
  const vulgar = VULGAR_FRACTION.exec(text)?.groups
  const fraction = FRACTION_OR_MIXED_NUMBER.exec(text)?.groups
  if (fraction && (Number(fraction.numerator) === 0 || Number(fraction.denominator) === 0)) return undefined
  const value = vulgar
    ? Number(vulgar.whole ?? 0) + VULGAR_FRACTIONS[vulgar.character]
    : fraction
    ? Number(fraction.whole ?? 0) + Number(fraction.numerator) / Number(fraction.denominator)
    : /^\d+(\.\d+)?$/.test(text)
      ? Number(text)
      : undefined
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined
}

const FRACTION_DENOMINATORS = [2, 3, 4, 8]

/**
 * A stored quantity as the editor shows it: a fraction or mixed number (`1/2`, `1 1/2`) when its
 * fractional part is exactly one of halves, thirds, quarters or eighths, otherwise plain decimal text.
 * Whatever it returns, `parseQuantity` reads back as the same number.
 */
function quantityText(quantity: number): string {
  const whole = Math.floor(quantity)
  const rest = quantity - whole
  for (const denominator of FRACTION_DENOMINATORS) {
    const numerator = Math.round(rest * denominator)
    if (numerator <= 0 || numerator >= denominator) continue
    const text = whole === 0 ? `${numerator}/${denominator}` : `${whole} ${numerator}/${denominator}`
    if (parseQuantity(text) === quantity) return text
  }
  return String(quantity)
}

/** The ids of the form's fields, which a problem names and the editor puts on the inputs. */
export const fieldId = {
  title: 'recipe-field-title',
  servings: 'recipe-field-servings',
  sourceUrl: 'recipe-field-source-url',
  ingredient: (ingredient: IngredientDraft, part: 'name' | 'quantity') => `recipe-field-ingredient-${ingredient.key}-${part}`,
  prepStep: (step: StepDraft) => `recipe-field-prep-step-${step.key}`,
  step: (step: StepDraft) => `recipe-field-step-${step.key}`,
}

/** Why a draft cannot be saved, in the words the form shows; `field` is the id of the field it is about, if one. */
export interface Problem {
  readonly message: string
  readonly field?: string
}

/** Whether an Ingredient row has nothing filled in, which saving drops rather than rejects. */
function isBlankIngredient(ingredient: IngredientDraft): boolean {
  return (
    ingredient.link.kind === 'unlinked' &&
    ingredient.unit === '' &&
    [ingredient.name, ingredient.quantity, ingredient.prepNote].every((text) => text.trim() === '')
  )
}

/** The Ingredient rows with something filled in, in order, leaving out the wholly empty ones. */
function filledIngredients(ingredients: readonly IngredientDraft[]): IngredientDraft[] {
  return ingredients.filter((ingredient) => !isBlankIngredient(ingredient))
}

/**
 * Only http(s) addresses are safe to follow as a link; other schemes can run script. The `//` is required because the
 * text is saved as typed, and a scheme-only form such as `https:example.com` parses but links as a relative path.
 */
function isWebAddress(value: string): boolean {
  if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) return false
  const { protocol } = new URL(value)
  return protocol === 'http:' || protocol === 'https:'
}

/** What stops a draft being saved, in the order the fields appear on the form; empty when it can be. */
export function fieldProblems(draft: RecipeDraft): Problem[] {
  const found: Problem[] = []
  if (draft.title.trim() === '') found.push({ message: 'Give the Recipe a title.', field: fieldId.title })
  const servings = draft.servings.trim()
  if (servings !== '' && !(Number.isInteger(Number(servings)) && Number(servings) > 0)) {
    found.push({ message: 'Enter a whole number above zero.', field: fieldId.servings })
  }
  const sourceUrl = draft.sourceUrl.trim()
  if (sourceUrl !== '' && !isWebAddress(sourceUrl)) {
    found.push({ message: 'Enter a full web address, such as https://example.com/soup.', field: fieldId.sourceUrl })
  }
  filledIngredients(draft.ingredients).forEach((ingredient) => {
    const quantity = ingredient.quantity.trim()
    if (ingredient.name.trim() === '') found.push({ message: 'Name the Ingredient.', field: fieldId.ingredient(ingredient, 'name') })
    if (quantity !== '' && parseQuantity(quantity) === undefined) {
      found.push({ message: 'Enter a number or fraction above zero, e.g. 1 1/2.', field: fieldId.ingredient(ingredient, 'quantity') })
    }
    if (ingredient.unit !== '' && quantity === '') {
      found.push({ message: 'Enter a quantity, or clear the unit.', field: fieldId.ingredient(ingredient, 'quantity') })
    }
  })
  return found
}


/** The link to `id`; as an Assumed Ingredient has no Item, linking clears an Assumed mark. */
export function linkedTo(id: core.ItemId): IngredientLink {
  return { kind: 'linked', itemId: id }
}

/** An Ingredient with no Item that is not Assumed. */
export const UNLINKED: IngredientLink = { kind: 'unlinked' }

/** An Assumed Ingredient, which has no Item. */
export const ASSUMED: IngredientLink = { kind: 'assumed' }

/** The link a stored Ingredient has. */
function linkOf(stored: Ingredient | null): IngredientLink {
  if (stored?.assumed === true) return ASSUMED
  return stored?.itemId === undefined ? UNLINKED : linkedTo(stored.itemId as core.ItemId)
}

function sameLink(a: IngredientLink, b: IngredientLink): boolean {
  return a.kind === b.kind && (a.kind !== 'linked' || a.itemId === (b as typeof a).itemId)
}

function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return value === undefined ? {} : ({ [key]: value } as { [P in K]: V })
}

function ingredientOf(draft: IngredientDraft): Ingredient {
  const { quantity: _q, unit: _u, prepNote: _p, ...stored } = draft.base ?? ({} as Partial<Ingredient>)
  // A link left as it was keeps the stored fields untouched; an edited one replaces them.
  const { itemId: _i, assumed: _a, ...unlinked } = stored
  const linkEdited = !sameLink(draft.link, linkOf(draft.base))
  const kept = linkEdited ? unlinked : stored
  const quantity = draft.quantity.trim()
  const prepNote = draft.prepNote.trim()
  return {
    ...kept,
    name: draft.name.trim(),
    ...(linkEdited
      ? {
          ...(draft.link.kind === 'linked' ? { itemId: draft.link.itemId } : {}),
          ...(draft.link.kind === 'assumed' ? { assumed: true as const } : {}),
        }
      : {}),
    ...optional('quantity', quantity === '' ? undefined : parseQuantity(quantity)),
    ...optional('unit', draft.unit === '' ? undefined : draft.unit),
    ...optional('prepNote', prepNote === '' ? undefined : prepNote),
  }
}

/** The trimmed text of each step, in order, leaving out the blank ones. */
function writtenSteps(steps: readonly StepDraft[]): string[] {
  return steps.map((s) => s.text.trim()).filter((text) => text !== '')
}

/**
 * The Recipe a valid draft stands for. `base` is the stored Recipe it started from, if any, so fields
 * the form does not edit are kept.
 */
export function recipeOf(draft: RecipeDraft, base?: Recipe): Recipe {
  const { servings: _s, sourceUrl: _u, notes: _n, ...kept } = base ?? {}
  const servings = draft.servings.trim()
  const sourceUrl = draft.sourceUrl.trim()
  const notes = draft.notes.trim()
  return {
    ...kept,
    title: draft.title.trim(),
    ingredients: filledIngredients(draft.ingredients).map(ingredientOf),
    prepSteps: writtenSteps(draft.prepSteps),
    steps: writtenSteps(draft.steps),
    ...optional('servings', servings === '' ? undefined : Number(servings)),
    ...optional('sourceUrl', sourceUrl === '' ? undefined : sourceUrl),
    ...optional('notes', notes === '' ? undefined : notes),
  } as Recipe
}

/** `list` with the row at `from` moved to `to`; out-of-range moves leave it as it was. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from < 0 || from >= list.length) return [...list]
  const next = [...list]
  const [row] = next.splice(from, 1)
  next.splice(to, 0, row)
  return next
}

/** `list` with the row at `index` merged with `fields`. */
export function updated<T>(list: readonly T[], index: number, fields: Partial<T>): T[] {
  return list.map((row, i) => (i === index ? { ...row, ...fields } : row))
}

/** `list` without the row at `index`. */
export function without<T>(list: readonly T[], index: number): T[] {
  return list.filter((_, i) => i !== index)
}

/** The ids of the fields whose own value differs between two drafts of the same Recipe; a unit change counts for its quantity field too, which carries the unit-without-quantity error. */
export function editedFields(before: RecipeDraft, after: RecipeDraft): string[] {
  const edited: string[] = []
  if (before.title !== after.title) edited.push(fieldId.title)
  if (before.servings !== after.servings) edited.push(fieldId.servings)
  if (before.sourceUrl !== after.sourceUrl) edited.push(fieldId.sourceUrl)
  for (const ingredient of after.ingredients) {
    const was = before.ingredients.find((candidate) => candidate.key === ingredient.key)
    if (was === undefined) continue
    if (was.name !== ingredient.name) edited.push(fieldId.ingredient(ingredient, 'name'))
    if (was.quantity !== ingredient.quantity || was.unit !== ingredient.unit) edited.push(fieldId.ingredient(ingredient, 'quantity'))
  }
  pushEditedSteps(edited, before.prepSteps, after.prepSteps, fieldId.prepStep)
  pushEditedSteps(edited, before.steps, after.steps, fieldId.step)
  return edited
}

/** Adds to `edited` the id of each step in `after` whose text differs from the step of the same key in `before`. */
function pushEditedSteps(edited: string[], before: readonly StepDraft[], after: readonly StepDraft[], idOf: (step: StepDraft) => string): void {
  for (const step of after) {
    if (before.find((candidate) => candidate.key === step.key)?.text !== step.text) edited.push(idOf(step))
  }
}
