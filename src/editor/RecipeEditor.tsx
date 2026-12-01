import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { core } from 'data-platform'
import { TopAppBar, TopAppBarActions } from 'household-ui/shell/TopAppBar.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Checkbox } from 'household-ui/ui/Checkbox.tsx'
import { ConfirmDialog } from 'household-ui/ui/ConfirmDialog.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { FieldError } from 'household-ui/ui/FieldError.tsx'
import { Icon } from 'household-ui/ui/Icon.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SearchBar } from 'household-ui/ui/SearchBar.tsx'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { Select } from 'household-ui/ui/Select.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { TextArea } from 'household-ui/ui/TextArea.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { useUniqueId } from 'household-ui/ui/useUniqueId.ts'
import Add from '~icons/material-symbols/add'
import ArrowDownward from '~icons/material-symbols/arrow-downward'
import ArrowUpward from '~icons/material-symbols/arrow-upward'
import Delete from '~icons/material-symbols/delete'
import { SAVED_OFFLINE_MESSAGE, useOnline } from '../connectivity/connectivity.tsx'
import type { ItemsPort, WatchedItem } from '../items/items-port.ts'
import { InvalidRecipeError, validatedRecipe, type Recipe, type RecipeEntry, type RecipeId, type RecipeStore } from '../recipes/recipe-store.ts'
import { StatePill } from '../recipes/FlagPill.tsx'
import { BackButton } from '../shell/BackButton.tsx'
import { CatalogueHandOff } from '../shell/CatalogueHandOff.tsx'
import { HOME_HREF, addToCatalogueHref, recipeHref } from '../routes.ts'
import {
  draftOf,
  isClean,
  emptyDraft,
  emptyIngredient,
  editedFields,
  emptyStep,
  fieldId,
  fieldProblems,
  linkedTo,
  UNLINKED,
  ASSUMED,
  moved,
  type Problem,
  recipeOf,
  UNITS,
  updated,
  without,
  type IngredientDraft,
  type IngredientLink,
  type IngredientUnit,
  type RecipeDraft,
  type StepDraft,
} from './recipe-form.ts'

export interface RecipeEditorProps {
  readonly store: RecipeStore
  /** Where the Items an Ingredient can be linked to are read from. */
  readonly itemsPort: ItemsPort
  /** The Recipe to edit; absent when creating a new one. */
  readonly entry?: RecipeEntry
  /** The Recipe the form opens on, in place of `entry`'s or an empty one: an unsaved Recipe the store refused. */
  readonly initial?: Recipe
  /** Called once a save has been handed to the store; offline it does not wait for the server. */
  readonly onSaved?: () => void
  /**
   * Called when the store rejects a save that `onSaved` or `onCreated` has already reported, with the Recipe
   * that was not saved, so a parent that has left the editor can keep it.
   */
  readonly onSaveFailed?: (recipe: Recipe, error: Error) => void
  /** Called with the new Recipe's id once the store has applied creating it, offline too; never called when editing. */
  readonly onCreated?: (id: RecipeId) => void
  /**
   * Called as soon as the Recipe is Soft deleted, so the parent can leave the editor at once; the snackbar's Undo
   * outlives the editor and restores the Recipe wherever the user is.
   */
  readonly onDeleted?: () => void
}

/** The editor's form, which Save in the top app bar submits from outside it. */
const FORM_ID = 'recipe-editor-form'

/** Whether a problem is about no one field, so it shows under the app bar and stays until the next Save. */
const isFieldless = (problem: Problem) => problem.field === undefined

/** The form that creates a Recipe, or edits `entry`. */
export function RecipeEditor({ store, itemsPort, entry, initial, onSaved, onSaveFailed, onCreated, onDeleted }: RecipeEditorProps) {
  const online = useOnline()
  const seed = initial ?? entry?.recipe
  const [draft, setDraft] = useState<RecipeDraft>(() => (seed ? draftOf(seed) : emptyDraft()))
  const [failure, setFailure] = useState<string | null>(null)
  const [blockers, setBlockers] = useState<Problem[]>([])
  const [items, setItems] = useState<readonly WatchedItem[] | null>(null)
  const [itemsFailed, setItemsFailed] = useState(false)
  const [refusals, setRefusals] = useState(0)
  const messages = useRef<HTMLDivElement>(null)
  // Save sits in the top app bar, far from the fields, so a refusal moves focus:
  // to the first field with a problem, or, when no field is involved, to the message region under the app bar.
  useEffect(() => {
    if (refusals === 0) return
    const field = blockers.find((problem) => !isFieldless(problem))?.field
    const target = field === undefined ? null : document.getElementById(field)
    if (target) {
      target.scrollIntoView?.({ block: 'center' })
      target.focus()
    } else {
      messages.current?.focus()
    }
  }, [refusals])
  const form = useRef<HTMLFormElement>(null)
  // A new Recipe starts in Title so the keyboard is up; an existing one leaves focus where it is.
  useEffect(() => {
    if (!entry) form.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])
  const [addedKey, setAddedKey] = useState<number | null>(null)
  useEffect(() => {
    if (addedKey !== null) form.current?.querySelector<HTMLElement>(`[data-row-key="${addedKey}"]`)?.focus()
  }, [addedKey])
  const errorOf = (field: string) => blockers.filter((problem) => problem.field === field).map((problem) => problem.message).join(' ') || undefined
  const fieldProps = (id: string): FieldProps => ({ id, error: errorOf(id) })
  useEffect(() => itemsPort.watchItems(setItems, () => setItemsFailed(true)), [itemsPort])
  const latest = useRef(draft)
  latest.current = draft
  const dirty = !isClean(draft, entry?.recipe)
  // Editing a field clears its own refusal at once; other fields' refusals, and problems with no field, stay until the next Save.
  const change = (fields: Partial<RecipeDraft>) => {
    const next = { ...latest.current, ...fields }
    const edited = editedFields(latest.current, next)
    latest.current = next // so a second change in the same tick builds on this one
    setDraft(next)
    if (edited.length > 0) setBlockers((found) => found.filter((problem) => isFieldless(problem) || !edited.includes(problem.field ?? '')))
  }

  const save = (event: Event) => {
    event.preventDefault()
    const recipe = recipeOf(draft, seed)
    const found = fieldProblems(draft)
    if (found.length === 0) found.push(...schemaProblems(recipe).map((message) => ({ message })))
    setBlockers(found)
    if (found.length > 0) {
      setRefusals((n) => n + 1)
      return
    }
    setFailure(null)
    let refusedAtOnce = false
    const refused = (error: Error) => {
      refusedAtOnce = true
      onSaveFailed?.(recipe, error)
      setFailure(error.message)
      setRefusals((n) => n + 1)
    }
    if (entry) {
      store.update(entry.id, recipe).catch(refused)
    } else {
      // A server refusal reaches `refused` through `create`; only a rejection before any write lands here.
      store
        .create(recipe, refused)
        .then((id) => onCreated?.(id))
        .catch((error: Error) => {
          refusedAtOnce = true
          setFailure(error.message)
          setRefusals((n) => n + 1)
        })
    }
    // The snackbar outlives the editor, which `onSaved` may leave at once. It waits for any immediate refusal, so a save
    // the store turned away is never also said to be saved.
    if (!online) setTimeout(() => !refusedAtOnce && showSnackbar({ text: SAVED_OFFLINE_MESSAGE }), 0)
    onSaved?.()
  }

  const softDelete = () => {
    if (!entry) return
    // The editor is gone by the time these reject, so they are shown on the snackbar, which outlives it.
    const reported = (what: string) => (error: Error) => showSnackbar({ text: `${what}: ${error.message}` })
    store.softDelete(entry.id).catch(reported(`${entry.recipe.title} was not deleted`))
    showSnackbar({
      text: `Deleted ${entry.recipe.title}`,
      action: {
        label: 'Undo',
        onAction: () => {
          store.restore(entry.id).catch(reported(`${entry.recipe.title} was not restored`))
        },
      },
    })
    onDeleted?.()
  }

  const [confirmingDelete, setConfirmingDelete] = useState(false)
  /** Deletes at once when the form is clean; otherwise opens the confirmation first. */
  const requestDelete = () => (dirty ? setConfirmingDelete(true) : softDelete())

  return (
    <>
      <TopAppBar title={entry ? 'Edit Recipe' : 'New Recipe'}>
        <TopAppBarActions>
          <Button type="submit" form={FORM_ID}>
            Save
          </Button>
        </TopAppBarActions>
        <div ref={messages} tabIndex={-1} class="recipe-messages">
          {blockers.filter(isFieldless).map(({ message }, index) => (
            <FieldError key={index} id={`recipe-problem-${index}`} error={message} />
          ))}
          <FieldError id="recipe-failure" error={failure ?? undefined} />
        </div>
        <form class="screen" id={FORM_ID} ref={form} noValidate onSubmit={save}>
          <BackButton fallback={entry ? recipeHref(entry.id) : HOME_HREF} dirty={dirty} discardMessage="Your changes to this Recipe will be lost." />
          <TextField label="Title" {...fieldProps(fieldId.title)} data-autofocus value={draft.title} onInput={(e) => change({ title: e.currentTarget.value })} />
          <TextField
            label="Servings"
            {...fieldProps(fieldId.servings)}
            inputMode="numeric"
            value={draft.servings}
            onInput={(e) => change({ servings: e.currentTarget.value })}
          />
          <TextField
            label="Source URL"
            {...fieldProps(fieldId.sourceUrl)}
            type="url"
            value={draft.sourceUrl}
            onInput={(e) => change({ sourceUrl: e.currentTarget.value })}
          />
          <EditorSection heading="Ingredients">
            <FieldError id="items-load-error" error={itemsFailed ? 'The Items could not be loaded, so Ingredients cannot be linked.' : undefined} />
            {draft.ingredients.map((ingredient, i) => (
              <IngredientRow
                key={ingredient.key}
                ingredient={ingredient}
                fieldProps={fieldProps}
                items={items}
                position={i + 1}
                last={i === draft.ingredients.length - 1}
                handOff={handOffFor(entry, draft, draft.ingredients[i])}
                onChange={(fields) =>
                  change({ ingredients: updated(draft.ingredients, i, fields) })
                }
                onMove={(by) => change({ ingredients: moved(draft.ingredients, i, i + by) })}
                onRemove={() => change({ ingredients: without(draft.ingredients, i) })}
              />
            ))}
            <Button
              variant="tonal"
              onClick={() => {
                const ingredient = emptyIngredient()
                change({ ingredients: [...draft.ingredients, ingredient] })
                setAddedKey(ingredient.key)
              }}
            >
              <Icon symbol={Add} />
              Add Ingredient
            </Button>
          </EditorSection>
          <StepList label="Prep Step" heading="Prep Steps" steps={draft.prepSteps} idOf={fieldId.prepStep} fieldProps={fieldProps} onChange={(prepSteps) => change({ prepSteps })} onAddedKey={setAddedKey} />
          <StepList label="Step" heading="Steps" steps={draft.steps} idOf={fieldId.step} fieldProps={fieldProps} onChange={(steps) => change({ steps })} onAddedKey={setAddedKey} />
          <TextArea label="Notes" value={draft.notes} onInput={(e) => change({ notes: e.currentTarget.value })} />
          {entry && (
            <Button variant="text" destructive onClick={requestDelete}>
              Delete Recipe
            </Button>
          )}
        </form>
      </TopAppBar>
      <ConfirmDialog
        open={confirmingDelete}
        title="Delete Recipe?"
        supportingText="Your unsaved changes to this Recipe will be lost."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={() => {
          setConfirmingDelete(false)
          softDelete()
        }}
        onCancel={() => setConfirmingDelete(false)}
      />
    </>
  )
}

/** What a field needs to be marked as a validation problem's subject: its id and the message beneath it. */
interface FieldProps {
  readonly id: string
  readonly error: string | undefined
}

interface IngredientRowProps {
  readonly ingredient: IngredientDraft
  /** The id of a field, with the message of the problem it was refused for, if any. */
  readonly fieldProps: (id: string) => FieldProps
  /** Every Item the Catalogue has, or null until they have arrived. */
  readonly items: readonly WatchedItem[] | null
  readonly position: number
  readonly last: boolean
  /** The Catalogue's add-Item hand-off for this Ingredient; absent when it has no name to hand over, or is not one of the saved Ingredients. */
  readonly handOff?: HandOff
  readonly onChange: (fields: Partial<IngredientDraft>) => void
  readonly onMove: (by: -1 | 1) => void
  readonly onRemove: () => void
}

function IngredientRow({ ingredient, fieldProps, items, position, last, handOff, onChange, onMove, onRemove }: IngredientRowProps) {
  const row = `Ingredient ${position}`
  const handOffNoteId = useUniqueId()
  const link = linkStatus(ingredient.link, items)
  const assumed = ingredient.link.kind === 'assumed'
  const toggleAssumed = (ticked: boolean) => onChange({ link: ticked ? ASSUMED : UNLINKED })
  return (
    <div class="row-card" role="group" aria-label={row}>
      <RowCardHeader label={row} first={position === 1} last={last} onMove={onMove} onRemove={onRemove}>
        {ingredient.name.trim() === '' ? row : ingredient.name}
      </RowCardHeader>
      <TextField label="Name" aria-label={`${row} name`} data-row-key={ingredient.key}
        {...fieldProps(fieldId.ingredient(ingredient, 'name'))}
        value={ingredient.name} onInput={(e) => onChange({ name: e.currentTarget.value })} />
      <div class="quantity-unit">
        <TextField
          label="Quantity"
          aria-label={`${row} quantity`}
          {...fieldProps(fieldId.ingredient(ingredient, 'quantity'))}
          inputMode="decimal"
          value={ingredient.quantity}
          onInput={(e) => onChange({ quantity: e.currentTarget.value })}
        />
        <Select
          label="Unit"
          aria-label={`${row} unit`}
          value={ingredient.unit}
          onChange={(e) => onChange({ unit: e.currentTarget.value as IngredientUnit | '' })}
        >
          <option value="">No unit</option>
          {UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
        </Select>
      </div>
      <TextField
        label="Prep note"
        aria-label={`${row} prep note`}
        value={ingredient.prepNote}
        onInput={(e) => onChange({ prepNote: e.currentTarget.value })}
      />
      {ingredient.link.kind === 'linked' && (
        <div class="linked-line">
          {link.kind === 'soft-deleted' && (
            <p>
              {row} is linked to {link.item ? `${link.item.name}, ` : ''}an Item the Catalogue has soft-deleted. Pick another
              Item to relink it.
            </p>
          )}
          {link.kind === 'unchecked' && <p>{row} is linked to an Item, but the Items have not loaded to check it.</p>}
          {link.kind === 'live' && (
            <p>
              Linked to {link.item.name} ({link.item.state})
            </p>
          )}
          <Button variant="text" aria-label={`Unlink ${row}`} onClick={() => onChange({ link: UNLINKED })}>
            Unlink
          </Button>
        </div>
      )}
      {ingredient.link.kind === 'unlinked' && handOff !== undefined && (
        <div class="catalogue-hand-off">
          <p id={handOffNoteId}>Not in the Catalogue yet</p>
          {handOff.kind === 'save-first' ? (
            <p>{SAVE_FIRST_NOTE}</p>
          ) : (
            <CatalogueHandOff href={handOff.href} aria-label={`Add ${row} to Catalogue`} aria-describedby={handOffNoteId}>
              Add to Catalogue
            </CatalogueHandOff>
          )}
        </div>
      )}
      {ingredient.link.kind !== 'linked' && (
        <ul>
          <ListRow
            headline="Assumed"
            supporting="Always at hand, e.g. water — never checked"
            control={
              <Checkbox
                aria-label={`${row} assumed`}
                checked={assumed}
                onChange={(e) => toggleAssumed(e.currentTarget.checked)}
              />
            }
          />
        </ul>
      )}
      {!assumed && (
        <ItemPicker label={row} name={ingredient.name.trim()} handOff={ingredient.link.kind === 'unlinked' ? handOff : undefined} linked={ingredient.link.kind === 'linked' ? ingredient.link.itemId : null} items={items ?? []} onPick={(item) => onChange({ link: linkedTo(item.id) })} />
      )}
    </div>
  )
}

const SAVE_FIRST_NOTE = 'Save the Recipe first to add this to the Catalogue.'

/** The Catalogue hand-off: a link to its add-Item page, or `save-first` where the editor cannot offer it yet. */
type HandOff = { readonly kind: 'link'; readonly href: string } | { readonly kind: 'save-first' }

/**
 * The Catalogue hand-off for an Ingredient of the Recipe being edited; absent when the Ingredient has no name to hand
 * over, or (defensively: a clean draft holds only saved Ingredients) is not one of the saved Ingredients.
 * The return URL names the saved Recipe `entry` by the Ingredient's position and name there, and following it
 * leaves the editor, so the link is only offered while the draft is the saved Recipe, with no unsaved edits to lose.
 */
function handOffFor(entry: RecipeEntry | undefined, draft: RecipeDraft, ingredient: IngredientDraft): HandOff | undefined {
  const name = ingredient.name.trim()
  if (name === '') return undefined
  if (!entry || !isClean(draft, entry.recipe)) return { kind: 'save-first' }
  const index = ingredient.base === null ? -1 : entry.recipe.ingredients.indexOf(ingredient.base)
  return index < 0 ? undefined : { kind: 'link', href: addToCatalogueHref(entry.id, index, name) }
}

type LinkStatus =
  | { readonly kind: 'none' }
  | { readonly kind: 'live'; readonly item: WatchedItem }
  /** `item` is absent when the Catalogue no longer lists the id, which counts as soft-deleted, as it does for makeability. */
  | { readonly kind: 'soft-deleted'; readonly item?: WatchedItem }
  | { readonly kind: 'unchecked' }

/** What an Ingredient's link to `itemId` amounts to, given the Items the Catalogue has (null until they arrive). */
function linkStatus(link: IngredientLink, items: readonly WatchedItem[] | null): LinkStatus {
  if (link.kind !== 'linked') return { kind: 'none' }
  if (items === null) return { kind: 'unchecked' }
  const item = items.find((candidate) => candidate.id === link.itemId)
  if (item === undefined) return { kind: 'soft-deleted' }
  return item.deleted ? { kind: 'soft-deleted', item } : { kind: 'live', item }
}

interface ItemPickerProps {
  /** The Ingredient's row label, as in "Ingredient 2". */
  readonly label: string
  /** The Ingredient's own name, trimmed; empty while it has none. */
  readonly name: string
  /** The Catalogue's add-Item hand-off for the Ingredient; absent when it has none to offer. */
  readonly handOff?: HandOff
  readonly items: readonly WatchedItem[]
  /** The Item the Ingredient is already linked to, which is not offered again. */
  readonly linked: core.ItemId | null
  readonly onPick: (item: WatchedItem) => void
}

/**
 * A dialog that searches the live Items by name, showing each one's State, and offers each match to link to; it opens
 * with the search filled in with the Ingredient's name (an empty search lists every pickable Item) and closes once an
 * Item is picked. When a query matches nothing it says so above the full list and offers the Catalogue hand-off, or says
 * to save the Recipe first.
 */
function ItemPicker({ label, name, handOff, items, linked, onPick }: ItemPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchId = useUniqueId()
  // The Dialog shows itself in a layout effect of its own, which runs first, so the field is on screen to take focus.
  useLayoutEffect(() => {
    if (open) document.getElementById(searchId)?.focus()
  }, [open, searchId])
  const needle = query.trim().toLowerCase()
  const pickable = items.filter((item) => !item.deleted && item.id !== linked)
  const matches = pickable.filter((item) => item.name.toLowerCase().includes(needle))
  // With nothing matching, the full list stays under the message so the picker is never a dead end.
  const listed = matches.length === 0 ? pickable : matches
  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const openWithName = () => {
    setQuery(name)
    setOpen(true)
  }
  const action = linked === null ? 'Choose' : 'Change'
  return (
    <>
      <Button variant="tonal" aria-label={`${action} Item for ${label}`} onClick={openWithName}>
        {action} Item
      </Button>
      <Dialog open={open} title={`${action} an Item for ${name === '' ? label : name}`} onClose={close} variant="full-screen">
        <SearchBar
          id={searchId}
          label="Search Items"
          value={query}
          onChange={setQuery}
          // The dialog sits inside the Recipe's form, where Enter would otherwise save it.
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault()
          }}
        />
        {needle !== '' && matches.length === 0 && (
          <p>
            No Items match.{' '}
            {handOff?.kind === 'save-first' && SAVE_FIRST_NOTE}
            {handOff?.kind === 'link' && <CatalogueHandOff href={handOff.href}>Add {name} to the Catalogue</CatalogueHandOff>}
          </p>
        )}
        <ul>
          {listed.map((item) => (
            <ListRow
              key={item.id}
              headline={item.name}
              trailing={<StatePill state={item.state} />}
              onActivate={() => {
                onPick(item)
                close()
              }}
            />
          ))}
        </ul>
        <DialogActions>
          <Button variant="text" onClick={close}>
            Cancel
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

interface StepListProps {
  /** Singular name of a row, as in "Step 2". */
  readonly label: string
  /** The section's heading, which also names its group. */
  readonly heading: string
  readonly steps: readonly StepDraft[]
  /** The id of a row's text field. */
  readonly idOf: (step: StepDraft) => string
  /** The id of a field, with the message of the problem it was refused for, if any. */
  readonly fieldProps: (id: string) => FieldProps
  readonly onChange: (steps: StepDraft[]) => void
  /** Called with the key of a step the list has just added, whose first field takes focus. */
  readonly onAddedKey: (key: number) => void
}

/** An ordered list of Prep Steps or Steps that can be added to, edited, removed and reordered. */
function StepList({ label, heading, steps, idOf, fieldProps, onChange, onAddedKey }: StepListProps) {
  return (
    <EditorSection heading={heading}>
      {steps.map((step, i) => {
        const row = `${label} ${i + 1}`
        return (
          <div key={step.key} class="step-row" role="group" aria-label={row}>
            <RowCardHeader
              label={row}
              first={i === 0}
              last={i === steps.length - 1}
              onMove={(by) => onChange(moved(steps, i, i + by))}
              onRemove={() => onChange(without(steps, i))}
            >
              <label for={idOf(step)}>{row}</label>
            </RowCardHeader>
            <TextArea
              label={row}
              aria-label={row}
              data-row-key={step.key}
              {...fieldProps(idOf(step))}
              value={step.text}
              onInput={(e) => {
                const text = e.currentTarget.value
                onChange(updated(steps, i, { text }))
              }}
            />
          </div>
        )
      })}
      <Button
        variant="tonal"
        onClick={() => {
          const step = emptyStep()
          onChange([...steps, step])
          onAddedKey(step.key)
        }}
      >
        <Icon symbol={Add} />
        Add {label}
      </Button>
    </EditorSection>
  )
}

/** A named group of the editor's form: a heading, which names the group, over its rows and Add button. */
function EditorSection({ heading, children }: { heading: string; children: ComponentChildren }) {
  const headingId = useUniqueId()
  return (
    <div class="editor-section" role="group" aria-labelledby={headingId}>
      <div id={headingId}>
        <SectionHeading level={2}>{heading}</SectionHeading>
      </div>
      {children}
    </div>
  )
}

interface RowCardHeaderProps extends RowControlsProps {
  /** The card's title: its row's name, or what stands for it. */
  readonly children: ComponentChildren
}

/** A row's card header: its title, then the row's Move and Remove controls, on one line. */
function RowCardHeader({ children, ...controls }: RowCardHeaderProps) {
  return (
    <div class="row-card-header">
      <span class="row-card-title">{children}</span>
      <RowControls {...controls} />
    </div>
  )
}

/** What the store's schema would refuse about `recipe`, found before anything is written. */
function schemaProblems(recipe: Recipe): string[] {
  try {
    validatedRecipe(recipe)
    return []
  } catch (error) {
    if (error instanceof InvalidRecipeError) return [...error.issues]
    throw error
  }
}

interface RowControlsProps {
  /** The row's name, as in "Step 2". */
  readonly label: string
  readonly first: boolean
  readonly last: boolean
  readonly onMove: (by: -1 | 1) => void
  readonly onRemove: () => void
}

/** Move up, Move down and Remove for one row of an ordered list, as icon buttons named for the row; a lone row has nowhere to move, so it gets no Move. */
function RowControls({ label, first, last, onMove, onRemove }: RowControlsProps) {
  const lone = first && last
  return (
    <div class="row-controls">
      {!lone && (
        <>
          <IconButton symbol={ArrowUpward} label={`Move ${label} up`} disabled={first} onClick={() => onMove(-1)} />
          <IconButton symbol={ArrowDownward} label={`Move ${label} down`} disabled={last} onClick={() => onMove(1)} />
        </>
      )}
      <IconButton symbol={Delete} label={`Remove ${label}`} onClick={onRemove} />
    </div>
  )
}
