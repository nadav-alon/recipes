import type { RefObject } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { core, recipes } from 'data-platform'
import { TopAppBar, TopAppBarActions } from 'household-ui/shell/TopAppBar.tsx'
import { AlertBanner } from 'household-ui/ui/AlertBanner.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { Switch } from 'household-ui/ui/Switch.tsx'
import { useUniqueId } from 'household-ui/ui/useUniqueId.ts'
import { useOnline } from '../connectivity/connectivity.tsx'
import type { ItemsPort } from '../items/items-port.ts'
import { BackButton } from '../shell/BackButton.tsx'
import { CatalogueHandOff } from '../shell/CatalogueHandOff.tsx'
import { HOME_HREF, addToCatalogueHref, navigate } from '../routes.ts'
import { FlagPill, OUT_TEXT, RUNNING_LOW_TEXT, type FlagTone } from './FlagPill.tsx'
import { hasTicks, readTicks } from '../cook/cook-ticks.ts'
import type { RecipeId } from './recipe-store.ts'
import { classifyIngredient, ingredientLabel, isBought, isWanted, type IngredientStatus, type ItemsById, type MissingReason } from './makeability.ts'

export interface RecipeViewProps {
  /** The Recipe's id, which the Catalogue's return URL names. */
  recipeId: RecipeId
  recipe: recipes.Recipe
  items: ItemsById
  /** Where "actually out" writes an Item's State. */
  itemsPort: ItemsPort
  /** Where the link to the Recipe's editor points. */
  editHref: string
  /** Where the Cook button opens cook mode. */
  cookHref: string
  /** Writes the Recipe Wanted or not Wanted; resolves once the server has it; rejects offline. */
  onSetWanted: (wanted: boolean) => Promise<void>
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** The Item a "Not out" tap marks, named in its snackbar. */
interface ItemMarking {
  /** The name of the Item whose State changes, which the snackbar names rather than the Ingredient. */
  itemName: string
  itemId: core.ItemId
}

/** What "actually out" changed, so Undo can put the Item back. */
interface MarkedOut extends ItemMarking {
  previous: core.State
}

/**
 * Puts a marked-out Item back, but only while it is still the `out` that marking set; a newer State is left alone.
 * It reads the Item from the port when called, so it holds after the Recipe view is gone.
 */
function undoMarkedOut(itemsPort: ItemsPort, marking: MarkedOut): void {
  let settled = false
  let stop: (() => void) | undefined
  const finish = () => {
    settled = true
    stop?.()
  }
  stop = itemsPort.watchItems(
    (items) => {
      if (settled) return
      // The write starts before the watch ends, while the port still knows the Item's State.
      if (items.find((item) => item.id === marking.itemId)?.state === 'out') {
        itemsPort.setItemState(marking.itemId, marking.previous).catch((error: unknown) => showSnackbar({ text: messageOf(error) }))
      }
      finish()
    },
    (error) => {
      if (!settled) showSnackbar({ text: messageOf(error) })
      finish()
    },
  )
  if (settled) stop()
}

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

/** Steps in order; the numbers come from a CSS counter (screens.css), so a step's `<li>` holds the step alone. */
function StepList({ steps }: { steps: readonly string[] }) {
  return (
    <ol class="step-list">
      {steps.map((step, index) => (
        <li key={index}>{step}</li>
      ))}
    </ol>
  )
}

/** An Ingredient's quantity, unit and prep note as one line; empty when it has none. */
export function ingredientDetail(ingredient: recipes.Ingredient): string {
  const amount = joinParts([quantityText(ingredient.quantity), unitText(ingredient.unit, ingredient.quantity)], ' ')
  return joinParts([amount, ingredient.prepNote], ', ')
}

function IngredientLine({
  ingredient,
  catalogueHref,
  items,
  bought,
  busy,
  onActuallyOut,
  onNotOut,
}: {
  ingredient: recipes.Ingredient
  /** The Catalogue hand-off for an Unlinked Ingredient; absent when it has no name to hand over. */
  catalogueHref?: string
  items: ItemsById
  /** Whether the Ingredient is Bought on its Recipe, which is when an Unlinked one counts as at home. */
  bought: boolean
  busy: boolean
  onActuallyOut: (marking: MarkedOut) => void
  /** Puts an Out Item back to the State it had before it was marked out here, or `enough` when that is not known. */
  onNotOut: (marking: ItemMarking) => void
}) {
  const status = classifyIngredient(ingredient, items, bought)
  const flagged = flag(status)
  const item = ingredient.itemId === undefined ? undefined : items.get(ingredient.itemId)
  const detail = ingredientDetail(ingredient)
  const name = ingredient.name.trim()
  const itemId = ingredient.itemId
  const itemAction = (label: string, text: string, onClick: () => void) => (
    <Button variant="text" aria-label={`Mark ${name} as ${label}`} disabled={busy} onClick={onClick}>
      {text}
    </Button>
  )
  const offersHandOff = itemId === undefined && status.kind !== 'assumed' && catalogueHref !== undefined
  const action =
    status.kind === 'at home' && itemId !== undefined && item !== undefined ? (
      itemAction('out', 'Actually out', () => onActuallyOut({ itemName: item.name, itemId, previous: item.state }))
    ) : status.kind === 'missing' && status.reason === 'item out' && itemId !== undefined && item !== undefined ? (
      itemAction('not out', 'Not out', () => onNotOut({ itemName: item.name, itemId }))
    ) : offersHandOff && catalogueHref !== undefined ? (
      <CatalogueHandOff href={catalogueHref} aria-label={`Add ${name} to Catalogue`}>
        Add to Catalogue
      </CatalogueHandOff>
    ) : undefined
  return (
    <ListRow
      headline={ingredientLabel(ingredient, items)}
      supporting={detail || undefined}
      muted={status.kind === 'missing'}
      stackTrailing={offersHandOff}
      trailing={
        flagged !== null || action !== undefined ? (
          <div class="trailing-cluster">
            {flagged !== null && <FlagPill text={flagged.text} tone={flagged.tone} />}
            {action}
          </div>
        ) : undefined
      }
    />
  )
}

/** The app bar's title element, found from the article that follows the bar. Kept beside the `.recipe-view` clamp in screens.css, which relies on the same two facts. */
function barTitleOf(article: HTMLElement | null): HTMLElement | null {
  return article?.previousElementSibling?.querySelector<HTMLElement>('.shell-top-bar__title') ?? null
}

/** Whether the app bar's title is cut short, so the body has to carry the whole of it. Re-measured when the bar resizes or the fonts load. */
function useBarTitleClamped(articleRef: RefObject<HTMLElement>, title: string): boolean {
  const [clamped, setClamped] = useState(false)
  useLayoutEffect(() => {
    const barTitle = barTitleOf(articleRef.current)
    if (!barTitle) return
    const measure = () => setClamped(barTitle.scrollHeight > barTitle.clientHeight)
    measure()
    window.addEventListener('resize', measure)
    // A late font swap can rewrap the title without resizing its clamped box.
    void document.fonts?.ready.then(measure)
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(barTitle)
    return () => {
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [articleRef, title])
  return clamped
}

export function RecipeView({ recipeId, recipe, items, itemsPort, editHref, cookHref, onSetWanted }: RecipeViewProps) {
  const [inFlight, setInFlight] = useState<ReadonlySet<core.ItemId>>(new Set())
  const [failure, setFailure] = useState<string | null>(null)

  // The Undo closure outlives the render that made it, so its guard reads the writes in flight from a ref.
  const inFlightRef = useRef<ReadonlySet<core.ItemId>>(inFlight)

  const setItemState = (itemId: core.ItemId, state: core.State, then: () => void) => {
    if (inFlightRef.current.has(itemId)) return
    setFailure(null)
    inFlightRef.current = new Set(inFlightRef.current).add(itemId)
    setInFlight(inFlightRef.current)
    itemsPort
      .setItemState(itemId, state)
      .then(then, (error: unknown) => {
        setFailure(messageOf(error))
      })
      .finally(() => {
        const next = new Set(inFlightRef.current)
        next.delete(itemId)
        inFlightRef.current = next
        setInFlight(next)
      })
  }

  const online = useOnline()
  const offlineNoteId = useUniqueId()
  const [wantedPending, setWantedPending] = useState(false)
  const toggleWanted = () => {
    if (wantedPending) return
    setFailure(null)
    setWantedPending(true)
    onSetWanted(!isWanted(recipe))
      .catch((error: unknown) => setFailure(messageOf(error)))
      .finally(() => setWantedPending(false))
  }

  // What each Item was marked out as in this view, while it stays out. `seenOut` is set once `items` has shown the
  // Item out; after that, any other State drops the entry, so a later out from elsewhere is not "restored" from it.
  const markedOut = useRef<Map<core.ItemId, { marking: MarkedOut; seenOut: boolean }>>(new Map())

  useEffect(() => {
    for (const [itemId, entry] of markedOut.current) {
      if (items.get(itemId)?.state === 'out') entry.seenOut = true
      else if (entry.seenOut) markedOut.current.delete(itemId)
    }
  }, [items])

  const markOut = (marking: MarkedOut) =>
    setItemState(marking.itemId, 'out', () => {
      markedOut.current.set(marking.itemId, { marking, seenOut: false })
      showSnackbar({
        text: `${marking.itemName} marked as out`,
        // The snackbar outlives this view, so Undo does not depend on it: it checks the Item when tapped.
        action: { label: 'Undo', onAction: () => undoMarkedOut(itemsPort, marking) },
      })
    })

  // The snackbar shows one message at a time, so this replaces any "marked as out" Undo.
  const markNotOut = (marking: ItemMarking) =>
    setItemState(marking.itemId, markedOut.current.get(marking.itemId)?.marking.previous ?? 'enough', () => {
      markedOut.current.delete(marking.itemId)
      showSnackbar({ text: `${marking.itemName} marked as not out` })
    })

  const articleRef = useRef<HTMLElement | null>(null)
  const titleClamped = useBarTitleClamped(articleRef, recipe.title)

  const resuming = hasTicks(readTicks(recipeId, recipe))
  const host = recipe.sourceUrl === undefined ? undefined : sourceHost(recipe.sourceUrl)

  return (
    <TopAppBar title={recipe.title}>
      <article class="screen recipe-view" ref={articleRef}>
        {titleClamped && (
          <p class="recipe-title" aria-hidden="true">
            {recipe.title}
          </p>
        )}
        <BackButton fallback={HOME_HREF} />
        <TopAppBarActions>
          <Button variant="text" onClick={() => navigate(editHref)}>
            Edit
          </Button>
        </TopAppBarActions>
        {failure !== null && <AlertBanner message={failure} />}
        <Button variant="filled" onClick={() => navigate(cookHref)}>
          {resuming ? 'Resume cooking' : 'Cook'}
        </Button>
        <Switch
          label="Want to make"
          checked={isWanted(recipe)}
          disabled={wantedPending || !online}
          aria-describedby={online ? undefined : offlineNoteId}
          onChange={toggleWanted}
        />
        {!online && (
          <p id={offlineNoteId} class="wanted-offline-note">
            Needs a connection
          </p>
        )}
        {recipe.servings !== undefined && <p>Servings: {recipe.servings}</p>}
        {recipe.sourceUrl !== undefined && (
          <p>
            <a
              href={recipe.sourceUrl}
              target="_blank"
              rel="noopener"
              class="ui-button ui-button--text source-link"
              aria-label={`Source, ${host}, opens in a new tab`}
            >
              {host} <span aria-hidden="true">↗</span>
            </a>
          </p>
        )}
        {recipe.ingredients.length > 0 && (
          <section>
            <SectionHeading level={2}>Ingredients</SectionHeading>
            <ul>
              {recipe.ingredients.map((ingredient, index) => (
                <IngredientLine
                  key={index}
                  ingredient={ingredient}
                  catalogueHref={ingredient.name.trim() === '' ? undefined : addToCatalogueHref(recipeId, index, ingredient.name.trim())}
                  items={items}
                  bought={isBought(recipe, ingredient.name)}
                  busy={ingredient.itemId !== undefined && inFlight.has(ingredient.itemId)}
                  onActuallyOut={markOut}
                  onNotOut={markNotOut}
                />
              ))}
            </ul>
          </section>
        )}
        {recipe.prepSteps.length > 0 && (
          <section>
            <SectionHeading level={2}>Prep Steps</SectionHeading>
            <StepList steps={recipe.prepSteps} />
          </section>
        )}
        {recipe.steps.length > 0 && (
          <section>
            <SectionHeading level={2}>Steps</SectionHeading>
            <StepList steps={recipe.steps} />
          </section>
        )}
        {recipe.notes !== undefined && (
          <section>
            <SectionHeading level={2}>Notes</SectionHeading>
            <p>{recipe.notes}</p>
          </section>
        )}
      </article>
    </TopAppBar>
  )
}

/** The host of a Recipe's Source URL; the URL as written when it does not parse. */
function sourceHost(sourceUrl: string): string {
  try {
    return new URL(sourceUrl).host
  } catch {
    return sourceUrl
  }
}
