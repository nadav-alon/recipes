import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { fieldId } from './recipe-form.ts'
import type { ComponentChild } from 'preact'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { core, recipes } from 'data-platform'
import { fakeItemsPort } from '../items/fake-items-port.ts'
import type { WatchedItem } from '../items/items-port.ts'
import { fakeRecipeStore } from '../recipes/fake-recipe-store.ts'
import type { RecipeEntry } from '../recipes/recipe-store.ts'
import { ConnectivityProvider } from '../connectivity/connectivity.tsx'
import { fakeConnectivity } from '../connectivity/fake-connectivity.ts'
import { RecipeEditor } from './RecipeEditor.tsx'
import { historyQuiet } from '../test/history-quiet.ts'

const item = (id: string, name: string, state: WatchedItem['state'], deleted = false): WatchedItem => ({
  id: core.itemId(id),
  name,
  state,
  deleted,
})

const CATALOGUE = [item('milk', 'Milk', 'running low'), item('oat-milk', 'Oat milk', 'enough'), item('flour', 'Flour', 'out'), item('beef', 'Beef', 'enough')]

function itemsPort(items: readonly WatchedItem[] = CATALOGUE) {
  return fakeItemsPort(items)
}

function renderWithSnackbar(ui: ComponentChild) {
  return render(
    <>
      {ui}
      <SnackbarHost />
    </>,
  )
}

const field = (name: string) => screen.getByLabelText(name)
/** The message under a field, by the field's id. */
const fieldError = (id: string) => document.getElementById(`${id}-error`) as HTMLElement
const SCHEMA_REFUSED = {
  id: recipes.recipeId('odd'),
  recipe: { title: 'Odd', ingredients: [{ name: 'Salt', assumed: false }], prepSteps: [], steps: [] },
} as unknown as RecipeEntry
/** The header of an Ingredient's card: its name and its Move and Remove controls. */
const headerOf = (card: HTMLElement) => card.querySelector<HTMLElement>('.row-card-header')
const openPicker = (row: string, action: 'Choose' | 'Change' = 'Choose') =>
  fireEvent.click(screen.getByRole('button', { name: `${action} Item for ${row}` }))
const pickerRow = (name: string) => screen.getByRole('button', { name })
/** The names of the Items the open picker lists, in order. */
const listedItems = () =>
  within(screen.getByRole('dialog'))
    .getAllByRole('button', { name: /^(Milk|Oat milk|Flour|Beef)$/ })
    .map((b) => b.textContent)
const search = () => within(screen.getByRole('dialog')).getByLabelText('Search Items')

function stored(store: ReturnType<typeof fakeRecipeStore>): RecipeEntry[] {
  let entries: readonly RecipeEntry[] = []
  store.watch((e) => (entries = e))()
  return [...entries]
}

describe('RecipeEditor top app bar', () => {
  it('titles the bar New Recipe when creating, with a back arrow', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    const bar = within(screen.getByRole('banner'))
    expect(bar.getByRole('heading', { name: 'New Recipe' })).toBeInTheDocument()
    expect(bar.getByRole('button', { name: 'Back' })).toBeInTheDocument()
  })

  it('titles the bar Edit Recipe when editing, with a back arrow', () => {
    const store = fakeRecipeStore([
      { id: recipes.recipeId('r1'), recipe: { title: 'Pancakes', ingredients: [], prepSteps: [], steps: [] } },
    ])
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={stored(store)[0]} />)
    const bar = within(screen.getByRole('banner'))
    expect(bar.getByRole('heading', { name: 'Edit Recipe' })).toBeInTheDocument()
    expect(bar.getByRole('button', { name: 'Back' })).toBeInTheDocument()
  })
})

describe('RecipeEditor initial focus', () => {
  it('focuses Title when creating a new Recipe', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    expect(field('Title')).toHaveFocus()
  })

  it('moves focus nowhere when editing an existing Recipe', () => {
    const store = fakeRecipeStore([
      { id: recipes.recipeId('r1'), recipe: { title: 'Pancakes', ingredients: [], prepSteps: [], steps: [] } },
    ])
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={stored(store)[0]} />)
    expect(document.body).toHaveFocus()
  })
})

describe('RecipeEditor focus after Add', () => {
  it('focuses the new Ingredient’s name after Add Ingredient, each time', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    expect(field('Ingredient 1 name')).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    expect(field('Ingredient 2 name')).toHaveFocus()
  })

  it('adds Ingredients with a quantity, a unit from the fixed set and a prep note', async () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} onSaved={onSaved} />)
    fireEvent.input(field('Title'), { target: { value: 'Stew' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(field('Ingredient 1 name'), { target: { value: 'Onion' } })
    fireEvent.input(field('Ingredient 1 quantity'), { target: { value: '2' } })
    fireEvent.change(field('Ingredient 1 unit'), { target: { value: 'piece' } })
    fireEvent.input(field('Ingredient 1 prep note'), { target: { value: 'sliced' } })
    expect([...(field('Ingredient 1 unit') as HTMLSelectElement).options].map((o) => o.value)).toEqual([
      '', 'g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'cup', 'piece',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store)[0].recipe.ingredients).toEqual([{ name: 'Onion', quantity: 2, unit: 'piece', prepNote: 'sliced' }])
  })

  it('removes and reorders Ingredients', async () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} onSaved={onSaved} />)
    fireEvent.input(field('Title'), { target: { value: 'Stew' } })
    for (const [i, name] of ['Onion', 'Beef', 'Salt'].entries()) {
      fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
      fireEvent.input(field(`Ingredient ${i + 1} name`), { target: { value: name } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Move Ingredient 3 up' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move Ingredient 1 down' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ingredient 3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store)[0].recipe.ingredients.map((i) => i.name)).toEqual(['Salt', 'Onion'])
  })
})

describe.each([
  ['Ingredient', 'Add Ingredient'],
  ['Prep Step', 'Add Prep Step'],
  ['Step', 'Add Step'],
] as const)('RecipeEditor %s row controls', (label, add) => {
  const addRows = (n: number) => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    for (let i = 0; i < n; i++) fireEvent.click(screen.getByRole('button', { name: add }))
  }

  it('are icon buttons, each named for its row', () => {
    addRows(2)
    const group = screen.getByRole('group', { name: `${label} 1` })
    const buttons = within(group).getAllByRole('button', { name: /^(Move|Remove) / })
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([`Move ${label} 1 up`, `Move ${label} 1 down`, `Remove ${label} 1`])
    for (const b of buttons) expect(b).toHaveClass('ui-icon-button')
  })

  it('show no Move on a lone row, but still Remove', () => {
    addRows(1)
    expect(screen.queryByRole('button', { name: `Move ${label} 1 up` })).toBeNull()
    expect(screen.queryByRole('button', { name: `Move ${label} 1 down` })).toBeNull()
    expect(screen.getByRole('button', { name: `Remove ${label} 1` })).toBeEnabled()
  })

  it('gain Move when a second row is added and lose it when back to one row', () => {
    addRows(1)
    expect(screen.queryByRole('button', { name: `Move ${label} 1 up` })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: add }))
    expect(screen.getByRole('button', { name: `Move ${label} 1 down` })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: `Remove ${label} 2` }))
    expect(screen.queryByRole('button', { name: `Move ${label} 1 up` })).toBeNull()
    expect(screen.queryByRole('button', { name: `Move ${label} 1 down` })).toBeNull()
  })

  it('disable the first row’s Move up and the last row’s Move down in a longer list', () => {
    addRows(2)
    expect(screen.getByRole('button', { name: `Move ${label} 1 up` })).toBeDisabled()
    expect(screen.getByRole('button', { name: `Move ${label} 1 down` })).toBeEnabled()
    expect(screen.getByRole('button', { name: `Move ${label} 2 up` })).toBeEnabled()
    expect(screen.getByRole('button', { name: `Move ${label} 2 down` })).toBeDisabled()
  })
})

describe.each([
  ['Prep Step', 'prepSteps'],
  ['Step', 'steps'],
] as const)('RecipeEditor %ss', (label, key) => {
  it('adds, edits, removes and reorders them', async () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} onSaved={onSaved} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Stew' } })
    for (const [i, text] of ['Chop', 'Brown', 'Simmer', 'Oops'].entries()) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${label}` }))
      fireEvent.input(screen.getByRole('textbox', { name: `${label} ${i + 1}` }), { target: { value: text } })
    }
    fireEvent.input(screen.getByRole('textbox', { name: `${label} 2` }), { target: { value: 'Brown well' } })
    fireEvent.click(screen.getByRole('button', { name: `Move ${label} 3 up` }))
    fireEvent.click(screen.getByRole('button', { name: `Move ${label} 1 down` }))
    fireEvent.click(screen.getByRole('button', { name: `Remove ${label} 4` }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store)[0].recipe[key]).toEqual(['Simmer', 'Chop', 'Brown well'])
  })
})

describe('RecipeEditor validation', () => {
  it('shows each problem as a household-ui field error', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(fieldError(fieldId.title)).toHaveClass('ui-field__error')
  })

  it('blocks saving a Recipe with no title and says why', () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} onSaved={onSaved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(fieldError(fieldId.title)).toHaveTextContent('Give the Recipe a title.')
    expect(onSaved).not.toHaveBeenCalled()
    expect(stored(store)).toEqual([])
  })

  it('blocks a unit without a quantity, then saves once it is fixed', async () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} onSaved={onSaved} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Soup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(screen.getByLabelText('Ingredient 1 name'), { target: { value: 'Salt' } })
    fireEvent.change(screen.getByLabelText('Ingredient 1 unit'), { target: { value: 'g' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a quantity, or clear the unit.')
    expect(field('Ingredient 1 quantity')).toHaveAccessibleDescription('Enter a quantity, or clear the unit.')
    expect(onSaved).not.toHaveBeenCalled()

    fireEvent.input(screen.getByLabelText('Ingredient 1 quantity'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('blocks a Recipe the schema refuses, says why and does not report it saved', () => {
    const store = fakeRecipeStore([SCHEMA_REFUSED])
    const update = vi.spyOn(store, 'update')
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={SCHEMA_REFUSED} onSaved={onSaved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('alert')).toHaveTextContent('ingredients.0.assumed')
    expect(onSaved).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })
})

describe('RecipeEditor editing', () => {
  const beef = { name: 'Beef', itemId: core.itemId('beef'), quantity: 500, unit: 'g' as const }
  const water = { name: 'Water', assumed: true as const }
  const entry: RecipeEntry = {
    id: recipes.recipeId('stew'),
    recipe: { title: 'Stew', ingredients: [beef, water], prepSteps: ['Cube'], steps: ['Simmer'], servings: 4, notes: 'Nice' },
  }

  it('shows the Recipe and updates it under the same id, keeping links and Assumed marks', async () => {
    const store = fakeRecipeStore([entry])
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onSaved={onSaved} />)
    expect(screen.getByLabelText('Title')).toHaveValue('Stew')
    expect(screen.getByLabelText('Ingredient 1 unit')).toHaveValue('g')

    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Beef stew' } })
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '' } })
    fireEvent.input(screen.getByLabelText('Ingredient 1 quantity'), { target: { value: '600' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store)).toEqual([
      {
        id: 'stew',
        recipe: {
          title: 'Beef stew',
          ingredients: [{ ...beef, quantity: 600 }, water],
          prepSteps: ['Cube'],
          steps: ['Simmer'],
          notes: 'Nice',
        },
      },
    ])
  })
})

describe('RecipeEditor deleting', () => {
  afterEach(resetSnackbar)

  const entry: RecipeEntry = {
    id: recipes.recipeId('stew'),
    recipe: { title: 'Stew', ingredients: [], prepSteps: [], steps: [] },
  }

  it('offers no delete while creating', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    expect(screen.queryByRole('button', { name: 'Delete Recipe' })).not.toBeInTheDocument()
  })

  it('Soft deletes the Recipe and offers Undo in a snackbar, which brings it back', async () => {
    const store = fakeRecipeStore([entry])
    const onDeleted = vi.fn()
    renderWithSnackbar(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onDeleted={onDeleted} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))

    expect(screen.getByRole('status')).toHaveTextContent('Deleted Stew')
    await waitFor(() => expect(stored(store)).toEqual([]))

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(stored(store).map((e) => e.id)).toEqual(['stew']))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('tells the parent at once, leaving Delete and Save usable, and Undo does not take it back', async () => {
    const store = fakeRecipeStore([entry])
    const onDeleted = vi.fn()
    renderWithSnackbar(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onDeleted={onDeleted} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))
    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Delete Recipe' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(stored(store).map((e) => e.id)).toEqual(['stew']))
    expect(onDeleted).toHaveBeenCalledTimes(1)
  })

  it('still restores the Recipe on Undo after the editor is gone', async () => {
    const store = fakeRecipeStore([entry])
    const { unmount } = render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} />)
    render(<SnackbarHost />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))
    unmount()
    expect(stored(store)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(stored(store).map((e) => e.id)).toEqual(['stew']))
  })

  it('takes the snackbar away after a while, leaving the Recipe deleted', async () => {
    vi.useFakeTimers()
    try {
      const store = fakeRecipeStore([entry])
      renderWithSnackbar(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} />)
      fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))
      await vi.advanceTimersByTimeAsync(6000)
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
      expect(stored(store)).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('RecipeEditor linking an Ingredient to an Item', () => {
  it('searches live Items by name, shows each State, and saves the link', async () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    render(
      <RecipeEditor
        store={store}
        itemsPort={itemsPort([...CATALOGUE, item('gone', 'Milk powder', 'enough', true)])}
        onSaved={onSaved}
      />,
    )
    fireEvent.input(field('Title'), { target: { value: 'Porridge' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(field('Ingredient 1 name'), { target: { value: 'Milk' } })

    openPicker('Ingredient 1')
    expect(screen.getByRole('dialog', { name: 'Choose an Item for Milk' })).toBeInTheDocument()
    expect(search()).toHaveFocus()
    expect(search()).toHaveValue('Milk')
    expect(screen.getAllByRole('button', { name: /^(Milk|Oat milk)$/ })).toHaveLength(2)
    fireEvent.input(search(), { target: { value: 'MILK' } })
    const dialog = within(screen.getByRole('dialog'))
    expect(listedItems()).toEqual(['Milk', 'Oat milk'])
    expect(dialog.queryByRole('button', { name: /^(Flour|Beef)$/ })).toBeNull()
    expect(dialog.getAllByRole('button', { name: /^(Milk|Oat milk)$/ }).map((b) => b.closest('li')?.textContent)).toEqual(['MilkRunning low', 'Oat milk'])
    expect(dialog.getByText('Running low')).toHaveClass('pill', 'ingredient-flag', 'ingredient-flag--running-low')
    fireEvent.input(search(), { target: { value: 'flour' } })
    expect(dialog.getByText('Out')).toHaveClass('pill', 'ingredient-flag', 'ingredient-flag--missing')
    fireEvent.input(search(), { target: { value: 'MILK' } })

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    openPicker('Ingredient 1')

    fireEvent.click(pickerRow('Oat milk'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Linked to Oat milk (enough)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store)[0].recipe.ingredients).toEqual([{ name: 'Milk', itemId: 'oat-milk' }])
  })
})

const entryOf = (id: string): RecipeEntry => ({
  id: recipes.recipeId('x'),
  recipe: { title: 'X', ingredients: [{ name: 'Beef', itemId: core.itemId(id) }], prepSteps: [], steps: [] },
})

describe('RecipeEditor adding to the Catalogue', () => {
  const edited = (ingredients: RecipeEntry['recipe']['ingredients']): RecipeEntry => ({
    id: recipes.recipeId('r 1'),
    recipe: { title: 'X', ingredients, prepSteps: [], steps: [] },
  })

  it('offers an Unlinked Ingredient the Catalogue hand-off, naming it and returning to this Recipe and Ingredient', () => {
    const entry = edited([{ name: 'Beef', itemId: core.itemId('beef') }, { name: 'Sea salt' }])
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)

    expect(screen.queryByRole('link', { name: 'Add Ingredient 1 to Catalogue' })).toBeNull()
    const href = screen.getByRole('link', { name: 'Add Ingredient 2 to Catalogue' }).getAttribute('href') as string
    const handOff = new URL(href, location.origin)
    expect(handOff.pathname).toBe('/home-catalogue/')
    const params = new URLSearchParams(handOff.hash.replace('#/items?', ''))
    expect(params.get('add')).toBe('Sea salt')
    expect(params.get('return')).toBe(`${location.origin}${location.pathname}#/recipes/r%201/ingredients/1/Sea%20salt`)
  })

  it('explains the button with a line saying the Ingredient is not in the Catalogue yet', () => {
    const entry = edited([{ name: 'Beef', itemId: core.itemId('beef') }, { name: 'Sea salt' }])
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    expect(screen.getAllByText('Not in the Catalogue yet')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Add Ingredient 2 to Catalogue' })).toHaveAccessibleDescription('Not in the Catalogue yet')
  })

  it('themes the hand-off as a household-ui text button inside the spaced hand-off wrapper', () => {
    const entry = edited([{ name: 'Sea salt' }])
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    const link = screen.getByRole('link', { name: 'Add Ingredient 1 to Catalogue' })
    expect(link).toHaveClass('ui-button', 'ui-button--text', 'catalogue-hand-off-link')
    expect(link.parentElement).toHaveClass('catalogue-hand-off')
  })

  it('stops offering it once the draft has unsaved edits, which following it would lose', () => {
    const entry = edited([{ name: 'Sea salt' }])
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    expect(screen.getByRole('link', { name: 'Add Ingredient 1 to Catalogue' })).toBeTruthy()

    fireEvent.input(field('Title'), { target: { value: 'Y' } })
    expect(screen.queryByRole('link', { name: /to Catalogue$/ })).toBeNull()
  })

  it('does not offer it for an Assumed Ingredient', () => {
    const entry = edited([{ name: 'Water', assumed: true }])
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    expect(screen.queryByRole('link', { name: /to Catalogue$/ })).toBeNull()
  })
})

describe('RecipeEditor unlinking and marking Assumed', () => {
  it('does not offer an Ingredient the Item it is already linked to', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} entry={entryOf('beef')} />)
    openPicker('Ingredient 1', 'Change')
    fireEvent.input(search(), { target: { value: 'b' } })
    expect(screen.getByText(/No Items match/)).toBeInTheDocument()
    expect(listedItems()).toEqual(['Milk', 'Oat milk', 'Flour'])
  })

  const beef = { name: 'Beef', itemId: core.itemId('beef'), quantity: 500, unit: 'g' as const }
  const entry: RecipeEntry = {
    id: recipes.recipeId('stew'),
    recipe: { title: 'Stew', ingredients: [beef, { name: 'Water', assumed: true as const }], prepSteps: [], steps: [] },
  }
  const save = async (store: ReturnType<typeof fakeRecipeStore>, onSaved: () => void) => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    return stored(store)[0].recipe.ingredients
  }

  it("shows Unlink and Change Item as the visible text of buttons that still name the row", () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    expect(screen.getByRole('button', { name: 'Unlink Ingredient 1' })).toHaveTextContent(/^Unlink$/)
    expect(screen.getByRole('button', { name: 'Change Item for Ingredient 1' })).toHaveTextContent(/^Change Item$/)
  })

  it('offers a linked Ingredient Change Item, and Choose Item again once unlinked', () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    expect(screen.getByRole('button', { name: 'Change Item for Ingredient 1' })).toHaveTextContent(/^Change Item$/)
    expect(screen.queryByRole('button', { name: 'Choose Item for Ingredient 1' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Ingredient 1' }))
    expect(screen.getByRole('button', { name: 'Choose Item for Ingredient 1' })).toHaveTextContent(/^Choose Item$/)
  })

  it('puts Unlink beside the linked line', () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    const line = screen.getByText(/^Linked to/).parentElement
    expect(line).toContainElement(screen.getByRole('button', { name: 'Unlink Ingredient 1' }))
  })

  it('unlinks an Ingredient, keeping the rest of the line', async () => {
    const store = fakeRecipeStore([entry])
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onSaved={onSaved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Ingredient 1' }))
    expect(screen.queryByText(/^Linked to/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Unlink Ingredient 1' })).toBeNull()

    expect((await save(store, onSaved))[0]).toEqual({ name: 'Beef', quantity: 500, unit: 'g' })
  })

  it('marking an unlinked Ingredient Assumed marks it, keeping the rest of the line', async () => {
    const store = fakeRecipeStore([entry])
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onSaved={onSaved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Ingredient 1' }))
    fireEvent.click(screen.getByLabelText('Ingredient 1 assumed'))
    fireEvent.click(screen.getByLabelText('Ingredient 2 assumed'))

    expect(await save(store, onSaved)).toEqual([
      { name: 'Beef', assumed: true, quantity: 500, unit: 'g' },
      { name: 'Water' },
    ])
  })

  it('explains Assumed under its checkbox', () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    const line = within(screen.getByRole('group', { name: 'Ingredient 2' })).getByText('Always at hand, e.g. water — never checked')
    expect(line.closest('li')?.textContent).toContain('Assumed')
  })

  it('hides Choose Item while Assumed is ticked', () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    expect(screen.queryByRole('button', { name: 'Choose Item for Ingredient 2' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Ingredient 1' }))
    expect(screen.getByRole('button', { name: 'Choose Item for Ingredient 1' })).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Ingredient 1 assumed'))
    expect(screen.queryByRole('button', { name: 'Choose Item for Ingredient 1' })).toBeNull()
    fireEvent.click(screen.getByLabelText('Ingredient 2 assumed'))
    expect(screen.getByRole('button', { name: 'Choose Item for Ingredient 2' })).toBeTruthy()
  })

  it('hides Assumed while an Ingredient is linked, and shows it after Unlink', () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    expect(screen.queryByLabelText('Ingredient 1 assumed')).toBeNull()
    expect(within(screen.getByRole('group', { name: 'Ingredient 1' })).queryByText('Assumed')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Ingredient 1' }))
    expect(screen.getByLabelText('Ingredient 1 assumed')).not.toBeChecked()
    expect(within(screen.getByRole('group', { name: 'Ingredient 1' })).getByText('Always at hand, e.g. water — never checked')).toBeTruthy()
  })

  it('unticking Assumed on an unlinked Ingredient leaves it unlinked', async () => {
    const store = fakeRecipeStore([entry])
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onSaved={onSaved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Ingredient 1' }))
    fireEvent.click(screen.getByLabelText('Ingredient 1 assumed'))
    fireEvent.click(screen.getByLabelText('Ingredient 1 assumed'))

    expect((await save(store, onSaved))[0]).toEqual({ name: 'Beef', quantity: 500, unit: 'g' })
  })

  it('an Ingredient that was Assumed can be linked to an Item once the mark is removed', async () => {
    const store = fakeRecipeStore([entry])
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onSaved={onSaved} />)
    fireEvent.click(screen.getByLabelText('Ingredient 2 assumed'))
    openPicker('Ingredient 2')
    fireEvent.input(search(), { target: { value: 'flour' } })
    fireEvent.click(pickerRow('Flour'))
    expect(screen.getByText(/^Linked to Flour/)).toBeTruthy()

    expect((await save(store, onSaved))[1]).toEqual({ name: 'Water', itemId: 'flour' })
  })
})

describe('RecipeEditor Ingredients linked to a soft-deleted Item', () => {
  const entryLinkedTo = (id: string): RecipeEntry => ({
    id: recipes.recipeId('porridge'),
    recipe: { title: 'Porridge', ingredients: [{ name: 'Milk', itemId: core.itemId(id) }], prepSteps: [], steps: [] },
  })
  const says = /Ingredient 1 is linked to .*an Item the Catalogue has soft-deleted/

  it.each([
    ['soft-deleted', [...CATALOGUE, item('old', 'Old milk', 'enough', true)]],
    ['no longer listed', CATALOGUE],
  ])('says so for an Item that is %s, and relinking replaces the link', async (_, items) => {
    const store = fakeRecipeStore([entryLinkedTo('old')])
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort(items)} entry={entryLinkedTo('old')} onSaved={onSaved} />)
    expect(screen.getByText(says)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Old milk/ })).toBeNull()

    openPicker('Ingredient 1', 'Change')
    fireEvent.input(search(), { target: { value: 'milk' } })
    fireEvent.click(pickerRow('Milk'))
    expect(screen.queryByText(says)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store)[0].recipe.ingredients).toEqual([{ name: 'Milk', itemId: 'milk' }])
  })

  it('does not say so for a live Item', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} entry={entryLinkedTo('milk')} />)
    expect(screen.queryByText(says)).toBeNull()
    expect(screen.getByText('Linked to Milk (running low)')).toBeTruthy()
  })

  it('says the link has not been checked before the Items have arrived', () => {
    render(
      <RecipeEditor
        store={fakeRecipeStore()}
        itemsPort={fakeItemsPort(CATALOGUE, { neverDelivers: true })}
        entry={entryLinkedTo('old')}
      />,
    )
    expect(screen.queryByText(says)).toBeNull()
    expect(screen.getByText(/Ingredient 1 is linked to an Item, but the Items have not loaded/)).toBeTruthy()
  })

  it('says the link has not been checked when the watch fails before delivering', () => {
    const port = fakeItemsPort(CATALOGUE, { neverDelivers: true })
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={port} entry={entryLinkedTo('old')} />)
    act(() => port.failWatches(new Error('permission-denied')))
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText(/Ingredient 1 is linked to an Item, but the Items have not loaded/)).toBeTruthy()
  })

  it('names the soft-deleted Item when the Catalogue still lists it', () => {
    render(
      <RecipeEditor
        store={fakeRecipeStore()}
        itemsPort={itemsPort([...CATALOGUE, item('old', 'Old milk', 'enough', true)])}
        entry={entryLinkedTo('old')}
      />,
    )
    expect(screen.getByText(/Ingredient 1 is linked to Old milk, an Item the Catalogue has soft-deleted/)).toBeTruthy()
  })
})

describe('RecipeEditor step textareas', () => {
  it.each([
    ['Prep Step', 'Add Prep Step'],
    ['Step', 'Add Step'],
  ])('focuses the new %s’s text after %s, each time', (row, add) => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: add }))
    expect(screen.getByRole('textbox', { name: `${row} 1` })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: add }))
    expect(screen.getByRole('textbox', { name: `${row} 2` })).toHaveFocus()
  })
})

describe('RecipeEditor Save placement', () => {
  it('puts Save in the top app bar, outside the form, and it still submits the form', async () => {
    const onCreated = vi.fn()
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} onCreated={onCreated} />)
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save.parentElement).toBe(within(screen.getByRole('banner')).getByRole('heading').nextElementSibling)
    expect(save.closest('form')).toBeNull()
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.click(save)
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
  })
})

describe('RecipeEditor Delete Recipe placement', () => {
  it('puts Delete Recipe at the foot of the form, and not in the top app bar', () => {
    const entry: RecipeEntry = {
      id: recipes.recipeId('stew'),
      recipe: { title: 'Stew', ingredients: [], prepSteps: [], steps: [] },
    }
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} entry={entry} />)
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: 'Delete Recipe' })).not.toBeInTheDocument()
    const form = screen.getByLabelText('Title').closest('form')!
    const del = within(form).getByRole('button', { name: 'Delete Recipe' })
    // A visible label, not only an aria-label.
    expect(del).toHaveTextContent('Delete Recipe')
    expect(form.lastElementChild).toBe(del)
  })
})

describe('RecipeEditor Delete Recipe with unsaved changes', () => {
  const entry: RecipeEntry = {
    id: recipes.recipeId('stew'),
    recipe: { title: 'Stew', ingredients: [], prepSteps: [], steps: [] },
  }

  it('asks before deleting, and deletes once confirmed', async () => {
    const store = fakeRecipeStore([entry])
    const onDeleted = vi.fn()
    renderWithSnackbar(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onDeleted={onDeleted} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Stewed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))
    expect(onDeleted).not.toHaveBeenCalled()
    expect(stored(store).map((e) => e.id)).toEqual(['stew'])

    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete Recipe?' })).getByRole('button', { name: 'Delete' }))
    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Deleted Stew')
    await waitFor(() => expect(stored(store)).toEqual([]))

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(stored(store).map((e) => e.id)).toEqual(['stew']))
  })

  it('keeps the Recipe and the edits when cancelled', () => {
    const store = fakeRecipeStore([entry])
    const onDeleted = vi.fn()
    renderWithSnackbar(<RecipeEditor store={store} itemsPort={itemsPort()} entry={entry} onDeleted={onDeleted} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Stewed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete Recipe?' })).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onDeleted).not.toHaveBeenCalled()
    expect(stored(store).map((e) => e.id)).toEqual(['stew'])
    expect(screen.getByLabelText('Title')).toHaveValue('Stewed')
  })
})

describe('RecipeEditor refused saves', () => {
  it('moves focus to the messages when a save is blocked by no field, then again on the next blocked save', () => {
    render(<RecipeEditor store={fakeRecipeStore([SCHEMA_REFUSED])} itemsPort={itemsPort()} entry={SCHEMA_REFUSED} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const alert = screen.getByRole('alert')
    expect(alert.closest('[tabindex]')).toHaveFocus()

    screen.getByLabelText('Title').focus()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(alert.closest('[tabindex]')).toHaveFocus()
  })

  it('moves focus to the messages when the store refuses the save', async () => {
    const store = fakeRecipeStore()
    vi.spyOn(store, 'create').mockRejectedValue(new Error('No write for you'))
    render(<RecipeEditor store={store} itemsPort={itemsPort()} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No write for you')
    expect(alert.closest('.recipe-messages')).not.toBeNull()
    await waitFor(() => expect(alert.closest('[tabindex]')).toHaveFocus())
  })
})

describe('RecipeEditor creating', () => {
  it('saves a Recipe leaving out a blank Prep Step and a trailing blank Step, and reopens without them', async () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    const { unmount } = render(<RecipeEditor store={store} itemsPort={itemsPort()} onSaved={onSaved} />)
    fireEvent.input(field('Title'), { target: { value: 'Soup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Step' }))
    fireEvent.input(screen.getByRole('textbox', { name: 'Step 1' }), { target: { value: 'Boil' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Prep Step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store)[0].recipe.steps).toEqual(['Boil'])
    expect(stored(store)[0].recipe.prepSteps).toEqual([])

    unmount()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={stored(store)[0]} />)
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('Boil')
    expect(screen.queryByRole('textbox', { name: 'Step 2' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Prep Step 1' })).toBeNull()
  })

  it('saves a Recipe leaving out a wholly empty Ingredient row, and reopens without it', async () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    const { unmount } = render(<RecipeEditor store={store} itemsPort={itemsPort()} onSaved={onSaved} />)
    fireEvent.input(field('Title'), { target: { value: 'Soup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store)[0].recipe.ingredients).toEqual([])

    unmount()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={stored(store)[0]} />)
    expect(screen.queryByRole('button', { name: /Remove Ingredient/ })).toBeNull()
  })

  it('reports the new Recipe\'s id once the store has created it', async () => {
    const store = fakeRecipeStore()
    const onCreated = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} onCreated={onCreated} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(stored(store)[0].id))
  })

  it('saves the title, Servings, source URL and notes as a new Recipe', async () => {
    const store = fakeRecipeStore()
    const onSaved = vi.fn()
    render(<RecipeEditor store={store} itemsPort={itemsPort()} onSaved={onSaved} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '4' } })
    fireEvent.input(screen.getByLabelText('Source URL'), { target: { value: 'https://example.com/p' } })
    fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'Rest the batter' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(stored(store).map((e) => e.recipe)).toEqual([
      {
        title: 'Pancakes',
        ingredients: [],
        prepSteps: [],
        steps: [],
        servings: 4,
        sourceUrl: 'https://example.com/p',
        notes: 'Rest the batter',
      },
    ])
  })
})

describe('RecipeEditor sections', () => {
  it('renders no fieldset, and heads Ingredients, Prep Steps and Steps, each a named group', () => {
    const { container } = render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    // household-ui's outlined fields draw their border with an aria-hidden fieldset; only a grouping fieldset is banned.
    expect(container.querySelector('fieldset:not(.ui-field__outline)')).toBeNull()
    for (const name of ['Ingredients', 'Prep Steps', 'Steps']) {
      const group = screen.getByRole('group', { name })
      expect(within(group).getByRole('heading', { level: 2, name })).toBeInTheDocument()
      expect(group).not.toHaveAttribute('aria-label') // named by its heading, so a screen reader says the name once
    }
  })
})

describe('RecipeEditor Ingredients', () => {
  it("puts an Ingredient's quantity and unit in one shared row", () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    const row = field('Ingredient 1 quantity').closest('.quantity-unit')
    expect(row).not.toBeNull()
    expect(row?.contains(field('Ingredient 1 unit'))).toBe(true)
    expect(row?.contains(field('Ingredient 1 name'))).toBe(false)
  })

  it("shows short visible labels on an Ingredient's fields and keeps the row in their accessible names", () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    const row = within(screen.getByRole('group', { name: 'Ingredient 1' }))
    for (const [visible, accessible] of [
      ['Name', 'Ingredient 1 name'],
      ['Quantity', 'Ingredient 1 quantity'],
      ['Unit', 'Ingredient 1 unit'],
      ['Prep note', 'Ingredient 1 prep note'],
    ]) {
      expect(row.getByText(visible, { selector: 'label' })).toHaveAttribute('for', row.getByLabelText(accessible).id)
    }
  })

  it("heads an Ingredient's card with its name as typed, or its position while it has none, beside Move and Remove", () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    const card = screen.getByRole('group', { name: 'Ingredient 1' })
    const header = headerOf(card)
    expect(header).not.toBeNull()
    expect(header).toHaveTextContent('Ingredient 1')
    fireEvent.input(field('Ingredient 1 name'), { target: { value: 'Sriracha' } })
    expect(header).toHaveTextContent('Sriracha')
    expect(header).not.toHaveTextContent('Ingredient 1')
    const inHeader = within(header as HTMLElement)
    expect(inHeader.getByRole('button', { name: 'Move Ingredient 1 down' })).toBeInTheDocument()
    expect(inHeader.getByRole('button', { name: 'Move Ingredient 1 up' })).toBeInTheDocument()
    expect(inHeader.getByRole('button', { name: 'Remove Ingredient 1' })).toBeInTheDocument()
    expect(header?.contains(field('Ingredient 1 name'))).toBe(false)
    expect(card.contains(field('Ingredient 1 name'))).toBe(true)
    expect(card.lastElementChild?.classList.contains('row-controls')).toBe(false)
    expect(card.querySelectorAll('.row-controls')).toHaveLength(1)
    expect(header?.querySelectorAll('.row-controls')).toHaveLength(1)
    for (const name of ['Ingredient 1 quantity', 'Ingredient 1 unit', 'Ingredient 1 prep note', 'Ingredient 1 assumed'])
      expect(card.contains(field(name))).toBe(true)
    expect(card.contains(screen.getByRole('button', { name: 'Choose Item for Ingredient 1' }))).toBe(true)
  })

  it.each([
    ['Prep Step', 'Add Prep Step'],
    ['Step', 'Add Step'],
  ])("labels a %s textarea with its row number, in a header that carries Move and Remove at the end", (kind, addButton) => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} onSaved={vi.fn()} />)
    for (let i = 0; i < 2; i++) fireEvent.click(screen.getByRole('button', { name: addButton }))
    const card = screen.getByRole('group', { name: `${kind} 1` })
    const row = within(card)
    expect(row.queryByText('Text')).toBeNull()
    const header = headerOf(card)
    const title = within(header!).getByText(`${kind} 1`, { selector: 'label' })
    expect(title).toHaveAttribute('for', row.getByRole('textbox', { name: `${kind} 1` }).id)
    expect(header?.lastElementChild).toHaveClass('row-controls')
    expect(card.querySelectorAll('.row-controls')).toHaveLength(1)
    expect(header?.contains(row.getByRole('textbox'))).toBe(false)
    expect([...card.querySelector('.row-controls')!.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([
      `Move ${kind} 1 up`, `Move ${kind} 1 down`, `Remove ${kind} 1`,
    ])
  })

  it.each([
    ['Prep Step', 'Add Prep Step'],
    ['Step', 'Add Step'],
  ])('renumbers the %s textareas when a row moves or is removed', (kind, addButton) => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} onSaved={vi.fn()} />)
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getByRole('button', { name: addButton }))
      fireEvent.input(screen.getByRole('textbox', { name: `${kind} ${i + 1}` }), { target: { value: `s${i + 1}` } })
    }
    fireEvent.click(screen.getByRole('button', { name: `Move ${kind} 3 up` }))
    expect(screen.getByRole('textbox', { name: `${kind} 2` })).toHaveValue('s3')
    fireEvent.click(screen.getByRole('button', { name: `Remove ${kind} 1` }))
    expect(screen.getByRole('textbox', { name: `${kind} 1` })).toHaveValue('s3')
    expect(screen.getByRole('textbox', { name: `${kind} 2` })).toHaveValue('s2')
    expect(screen.queryByRole('textbox', { name: `${kind} 3` })).toBeNull()
  })

  it('puts every Prep Step and Step textarea in a .step-row, and the Notes textarea outside one', () => {
    render(
      <RecipeEditor
        store={fakeRecipeStore()}
        itemsPort={itemsPort()}
        entry={{ id: recipes.recipeId('r1'), recipe: { title: 'X', ingredients: [], prepSteps: ['Cube'], steps: ['Simmer', 'Serve'] } }}
      />,
    )
    for (const name of ['Prep Step 1', 'Step 1', 'Step 2']) expect(screen.getByRole('textbox', { name }).closest('.step-row')).not.toBeNull()
    expect(field('Notes').closest('.step-row')).toBeNull()
  })
})

describe('RecipeEditor field order', () => {
  it('ends with Notes, after Steps', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Step' }))
    const firstStep = screen.getByRole('textbox', { name: 'Step 1' })
    const notes = field('Notes')
    const fields = [...notes.closest('form')!.querySelectorAll('input, textarea, select')]
    expect(fields.slice(-2)).toEqual([firstStep, notes])
  })
})

describe('RecipeEditor item picker search bar', () => {
  it("renders household-ui's SearchBar input, whose Clear search button empties the search", () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(field('Ingredient 1 name'), { target: { value: 'Milk' } })
    openPicker('Ingredient 1')
    expect(search()).toHaveValue('Milk')
    expect(search()).toHaveClass('ui-search-bar__input')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear search' }))
    expect(search()).toHaveValue('')
  })
})

describe('RecipeEditor item picker without an Ingredient name', () => {
  it('opens with an empty search listing every pickable Item', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    openPicker('Ingredient 1')
    expect(search()).toHaveValue('')
    expect(screen.getByRole('dialog', { name: 'Choose an Item for Ingredient 1' })).toBeInTheDocument()
    expect(listedItems()).toEqual(['Milk', 'Oat milk', 'Flour', 'Beef'])
  })
})

describe('RecipeEditor item picker with no match', () => {
  const SAVE_FIRST = 'Save the Recipe first to add this to the Catalogue.'

  const entry: RecipeEntry = {
    id: recipes.recipeId('r'),
    recipe: { title: 'X', ingredients: [{ name: 'Sea salt' }], prepSteps: [], steps: [] },
  }

  it('says no Items match and offers the Catalogue hand-off', () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    openPicker('Ingredient 1')
    fireEvent.input(search(), { target: { value: 'zzz' } })
    expect(screen.getByText(/No Items match/)).toBeInTheDocument()
    expect(screen.getByText(/No Items match/)).not.toHaveTextContent(SAVE_FIRST)
    const handOff = screen.getByRole('link', { name: 'Add Sea salt to the Catalogue' })
    expect(handOff).toHaveClass('ui-button', 'ui-button--text')
    expect(handOff.getAttribute('href')).toBe(screen.getByRole('link', { name: 'Add Ingredient 1 to Catalogue' }).getAttribute('href'))
  })

  it('keeps the full list of Items under the message', () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    openPicker('Ingredient 1')
    fireEvent.input(search(), { target: { value: 'zzz' } })
    expect(screen.getByText(/No Items match/)).toBeInTheDocument()
    expect(listedItems()).toEqual(['Milk', 'Oat milk', 'Flour', 'Beef'])
    const list = within(screen.getByRole('dialog')).getByText('Flour').closest('ul')!
    expect(screen.getByText(/No Items match/).compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says it without the hand-off where the editor cannot offer it', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    openPicker('Ingredient 1')
    fireEvent.input(search(), { target: { value: 'zzz' } })
    expect(screen.getByText(/No Items match/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /to the Catalogue$/ })).toBeNull()
  })


  it('says to save the Recipe first, in place of the hand-off, in a new Recipe', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(field('Ingredient 1 name'), { target: { value: 'Sea salt' } })
    openPicker('Ingredient 1')
    fireEvent.input(search(), { target: { value: 'zzz' } })
    expect(screen.getByText(/No Items match/)).toBeInTheDocument()
    expect(screen.getByText(/No Items match/)).toHaveTextContent(`No Items match. ${SAVE_FIRST}`)
    expect(screen.queryByRole('link', { name: /Catalogue$/ })).toBeNull()
  })

  it('says to save first in the picker and on the card once an Edit has unsaved edits', () => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    expect(screen.queryByText(SAVE_FIRST)).toBeNull()
    fireEvent.input(field('Title'), { target: { value: 'Y' } })
    expect(screen.getByText(SAVE_FIRST)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add Ingredient 1 to Catalogue' })).toBeNull()
    openPicker('Ingredient 1')
    fireEvent.input(search(), { target: { value: 'zzz' } })
    expect(screen.getByText(/No Items match/)).toHaveTextContent(`No Items match. ${SAVE_FIRST}`)
    expect(screen.getAllByText(SAVE_FIRST)).toHaveLength(1)
    expect(screen.queryByRole('link', { name: /Catalogue$/ })).toBeNull()
  })

  it('says to save first on the card of a named Unlinked Ingredient in a new Recipe, with no link', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(field('Ingredient 1 name'), { target: { value: 'Sea salt' } })
    expect(screen.getByText('Not in the Catalogue yet')).toBeInTheDocument()
    expect(screen.getByText(SAVE_FIRST)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add Ingredient 1 to Catalogue' })).toBeNull()
  })

  it('offers neither the hand-off nor the save-first line when the Ingredient has no name', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    expect(screen.queryByText(SAVE_FIRST)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Add Ingredient 1 to Catalogue' })).toBeNull()
    openPicker('Ingredient 1')
    fireEvent.input(search(), { target: { value: 'zzz' } })
    expect(screen.queryByText(SAVE_FIRST)).toBeNull()
    expect(screen.queryByRole('link', { name: /Catalogue$/ })).toBeNull()
  })

  it.each([
    ['a blank Ingredient added to a saved Recipe', ''],
    ['a whitespace-only name', '   '],
  ])('offers neither the hand-off nor the save-first line for %s', (_label, name) => {
    render(<RecipeEditor store={fakeRecipeStore([entry])} itemsPort={itemsPort()} entry={entry} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(field('Ingredient 2 name'), { target: { value: name } })
    expect(screen.getAllByText(SAVE_FIRST)).toHaveLength(1) // Ingredient 1's card alone
    expect(screen.queryByRole('link', { name: 'Add Ingredient 2 to Catalogue' })).toBeNull()
    openPicker('Ingredient 2')
    fireEvent.input(search(), { target: { value: 'zzz' } })
    expect(screen.getByText(/No Items match/)).not.toHaveTextContent(SAVE_FIRST)
    expect(screen.queryByRole('link', { name: /Add .* to the Catalogue$/ })).toBeNull()
  })

  it('says it without the hand-off for an Ingredient that is already linked', () => {
    const linked = entryOf('beef')
    render(<RecipeEditor store={fakeRecipeStore([linked])} itemsPort={itemsPort()} entry={linked} />)
    openPicker('Ingredient 1', 'Change')
    fireEvent.input(search(), { target: { value: 'zzz' } })
    expect(screen.getByText(/No Items match/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /to the Catalogue$/ })).toBeNull()
  })
})

describe('RecipeEditor validation in place', () => {
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  it('marks each field a problem is about, with its message beneath it', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(field('Servings'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(field('Ingredient 1 name'), { target: { value: 'Salt' } })
    fireEvent.input(field('Ingredient 1 quantity'), { target: { value: 'lots' } })
    save()

    expect(field('Title')).toBeInvalid()
    expect(field('Title')).toHaveAccessibleDescription('Give the Recipe a title.')
    expect(field('Servings')).toHaveAccessibleDescription('Enter a whole number above zero.')
    expect(field('Ingredient 1 quantity')).toBeInvalid()
    expect(field('Ingredient 1 quantity')).toHaveAccessibleDescription('Enter a number or fraction above zero, e.g. 1 1/2.')
    expect(field('Ingredient 1 name')).not.toBeInvalid()
  })

  it('focuses the first field with a problem, scrolling to it', () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    onTestFinished(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    })
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(field('Servings'), { target: { value: 'abc' } })
    save()

    expect(field('Title')).toHaveFocus()
    expect(scrolled).toHaveBeenCalledOnce()
    expect(scrolled.mock.contexts[0]).toBe(field('Title'))
  })

  it('reports an invalid Source URL inline in the same Save as other problems, and focuses the first field in error', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(field('Title'), { target: { value: 'Soup' } })
    fireEvent.input(field('Servings'), { target: { value: 'abc' } })
    fireEvent.input(field('Source URL'), { target: { value: 'not a url' } })
    save()

    expect(field('Source URL')).toBeInvalid()
    expect(field('Source URL')).toHaveAccessibleDescription('Enter a full web address, such as https://example.com/soup.')
    expect(field('Servings')).toHaveAccessibleDescription('Enter a whole number above zero.')
    expect(field('Servings')).toHaveFocus()
    expect(document.querySelector('form')).toHaveProperty('noValidate', true)
  })

  it('focuses an invalid Source URL when it is the only problem', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(field('Title'), { target: { value: 'Soup' } })
    fireEvent.input(field('Source URL'), { target: { value: 'not a url' } })
    save()
    expect(field('Source URL')).toHaveFocus()
  })

  it('shows each field problem once, under its field, with no summary list', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(field('Servings'), { target: { value: 'abc' } })
    save()

    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      'Give the Recipe a title.',
      'Enter a whole number above zero.',
    ])
    expect(screen.queryByText('This Recipe cannot be saved yet:')).toBeNull()
  })

  it('shows a problem with no field in a region directly under the app bar', () => {
    render(<RecipeEditor store={fakeRecipeStore([SCHEMA_REFUSED])} itemsPort={itemsPort()} entry={SCHEMA_REFUSED} />)
    save()
    const region = screen.getByRole('alert').closest('[tabindex]') as HTMLElement
    expect(region).toHaveFocus()
    expect(region.previousElementSibling).toBe(screen.getByRole('banner'))
  })

  it('leaves the error state of a field corrected and saved again', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(field('Servings'), { target: { value: 'abc' } })
    save()
    fireEvent.input(field('Title'), { target: { value: 'Soup' } })
    save()

    expect(field('Title')).not.toBeInvalid()
    expect(field('Servings')).toBeInvalid()
    expect(field('Servings')).toHaveFocus()
  })
})

describe('RecipeEditor leaving with unsaved changes', () => {
  const pancakes = (): RecipeEntry => ({
    id: recipes.recipeId('r1'),
    recipe: { title: 'Pancakes', ingredients: [], prepSteps: [], steps: [] },
  })
  const appBarBack = () => fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Back' }))
  const dialog = () => screen.getByRole('dialog', { name: 'Discard changes?' })
  const modal = () => document.querySelector('dialog')!
  const answer = (name: 'Discard' | 'Cancel') => fireEvent.click(within(dialog()).getByRole('button', { name }))
  /** The leave guard's entry is the current one: the dialog's own entry is gone and the editor was not left. */
  const stayedOnGuard = () => {
    expect(location.hash).toBe('#/recipes/new')
    expect(history.state).toMatchObject({ leaveGuard: expect.any(Number) })
  }
  const routed = () => dispatchEvent(new HashChangeEvent('hashchange'))

  // household-ui's Dialog waits for the pop it issued to land before the next one opens; unmounting the editor takes its leave guard off with a real Back, which is let land before the next test starts.
  afterEach(async () => {
    vi.restoreAllMocks()
    cleanup()
    await historyQuiet()
  })

  it.each([
    ['a Recipe being edited', true],
    ['a new Recipe', false],
  ])('app bar Back from a clean editor of %s leaves at once', (_name, editing) => {
    routed()
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const store = fakeRecipeStore([pancakes()])
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={editing ? stored(store)[0] : undefined} />)
    appBarBack()
    expect(back).toHaveBeenCalledOnce()
    expect(modal()).not.toHaveAttribute('open')
  })

  it.each([
    ['a Recipe being edited', true],
    ['a new Recipe', false],
  ])('app bar Back from a dirty editor of %s asks, and Cancel stays with the edits', async (_name, editing) => {
    const store = fakeRecipeStore([pancakes()])
    await openedFromElsewhere(() =>
      render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={editing ? stored(store)[0] : undefined} />),
    )
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    appBarBack()
    expect(modal()).toHaveAttribute('open')
    answer('Cancel')
    expect(modal()).not.toHaveAttribute('open')
    await historyQuiet()
    stayedOnGuard()
    expect(field('Title')).toHaveValue('Waffles')
  })

  it('the prompt is named by its title and described by its supporting line', () => {
    routed()
    vi.spyOn(history, 'back').mockImplementation(() => {})
    render(<RecipeEditor store={fakeRecipeStore([])} itemsPort={itemsPort()} />)
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    appBarBack()
    expect(dialog()).toHaveAccessibleName('Discard changes?')
    expect(dialog()).toHaveAccessibleDescription('Your changes to this Recipe will be lost.')
  })

  it('the prompt offers Cancel then Discard in a dialog action row', () => {
    routed()
    vi.spyOn(history, 'back').mockImplementation(() => {})
    render(<RecipeEditor store={fakeRecipeStore([])} itemsPort={itemsPort()} />)
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    appBarBack()
    const row = dialog().querySelector('.ui-dialog-actions')!
    expect(within(row as HTMLElement).getAllByRole('button').map((button) => button.textContent)).toEqual(['Cancel', 'Discard'])
    expect(within(dialog()).getByRole('button', { name: 'Discard' }).className).toMatch(/destructive/)
  })

  it('Escape keeps the edits', async () => {
    await openedFromElsewhere(() => render(<RecipeEditor store={fakeRecipeStore([])} itemsPort={itemsPort()} />))
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    appBarBack()
    fireEvent(modal(), new Event('cancel', { cancelable: true }))
    expect(modal()).not.toHaveAttribute('open')
    await historyQuiet()
    stayedOnGuard()
    expect(field('Title')).toHaveValue('Waffles')
  })

  it('a tap on the backdrop keeps the edits', async () => {
    await openedFromElsewhere(() => render(<RecipeEditor store={fakeRecipeStore([])} itemsPort={itemsPort()} />))
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    appBarBack()
    fireEvent.mouseDown(modal(), { clientX: -1, clientY: -1 })
    fireEvent.click(modal(), { clientX: -1, clientY: -1 })
    expect(modal()).not.toHaveAttribute('open')
    await historyQuiet()
    stayedOnGuard()
    expect(field('Title')).toHaveValue('Waffles')
  })

  it('app bar Back after adding a blank Step to a saved Recipe still asks', () => {
    routed()
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const store = fakeRecipeStore([pancakes()])
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={stored(store)[0]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Step' }))
    appBarBack()
    expect(modal()).toHaveAttribute('open')
    expect(back).not.toHaveBeenCalled()
  })

  /** Opens the editor on top of an earlier screen, as navigating to it would. */
  const openedFromElsewhere = async (render_: () => void) => {
    location.hash = '#/earlier'
    await waitFor(() => expect(location.hash).toBe('#/earlier'))
    location.hash = '#/recipes/new'
    await waitFor(() => expect(location.hash).toBe('#/recipes/new'))
    // The navigations above raise popstate events of their own a little later, which must not land on the editor's own history entries.
    await historyQuiet()
    render_()
  }

  it.each([
    ['a Recipe being edited', true],
    ['a new Recipe', false],
  ])('Discard from the app bar leaves a dirty editor of %s', async (_name, editing) => {
    const store = fakeRecipeStore([pancakes()])
    await openedFromElsewhere(() =>
      render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={editing ? stored(store)[0] : undefined} />),
    )
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    appBarBack()
    answer('Discard')
    await waitFor(() => expect(location.hash).toBe('#/earlier'))
  })

  it.each([
    ['a Recipe being edited', true],
    ['a new Recipe', false],
  ])("the browser's Back from a dirty editor of %s asks, and Cancel stays, and the next Back asks again", async (_name, editing) => {
    const store = fakeRecipeStore([pancakes()])
    await openedFromElsewhere(() =>
      render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={editing ? stored(store)[0] : undefined} />),
    )
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    history.back()
    await waitFor(() => expect(modal()).toHaveAttribute('open'))
    expect(location.hash).toBe('#/recipes/new')
    answer('Cancel')
    expect(modal()).not.toHaveAttribute('open')
    expect(field('Title')).toHaveValue('Waffles')
    // The dialog pops its own history entry as it closes; the next Back is the user's, after that has landed.
    await historyQuiet()
    history.back()
    await waitFor(() => expect(modal()).toHaveAttribute('open'))
    expect(location.hash).toBe('#/recipes/new')
  })

  it.each([
    ['a Recipe being edited', true],
    ['a new Recipe', false],
  ])("Discard after the browser's Back leaves a dirty editor of %s", async (_name, editing) => {
    const store = fakeRecipeStore([pancakes()])
    await openedFromElsewhere(() =>
      render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={editing ? stored(store)[0] : undefined} />),
    )
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    history.back()
    await waitFor(() => expect(modal()).toHaveAttribute('open'))
    answer('Discard')
    await waitFor(() => expect(location.hash).toBe('#/earlier'))
  })

  it("a second browser Back while the dialog is open stays and keeps asking", async () => {
    await openedFromElsewhere(() => render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />))
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    history.back()
    await waitFor(() => expect(modal()).toHaveAttribute('open'))
    history.back()
    await historyQuiet()
    expect(location.hash).toBe('#/recipes/new')
    expect(history.state).toHaveProperty('ui-dialog') // asking again, on a fresh entry of the dialog's own above the guard's
    expect(modal()).toHaveAttribute('open')
    expect(field('Title')).toHaveValue('Waffles')
    answer('Discard')
    await waitFor(() => expect(location.hash).toBe('#/earlier'))
  })

  it('Discard still leaves after a reload left a guard entry in the history state', async () => {
    await openedFromElsewhere(() => render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />))
    // What a reload on a guard entry leaves: the entry keeps its mark, the module forgets its guard.
    history.replaceState({ ...history.state, leaveGuard: 1 }, '')
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    appBarBack()
    answer('Discard')
    await waitFor(() => expect(location.hash).toBe('#/earlier'))
  })

  it("the browser's Back from a clean editor leaves without asking", async () => {
    await openedFromElsewhere(() => render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />))
    history.back()
    await waitFor(() => expect(location.hash).toBe('#/earlier'))
    expect(modal()).not.toHaveAttribute('open')
  })

  it('treats a form edited back to what it opened on as clean', () => {
    routed()
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const store = fakeRecipeStore([pancakes()])
    render(<RecipeEditor store={store} itemsPort={itemsPort()} entry={stored(store)[0]} />)
    fireEvent.input(field('Title'), { target: { value: 'Waffles' } })
    fireEvent.input(field('Title'), { target: { value: 'Pancakes' } })
    back.mockClear() // whatever the browser's Back guard did while the form was dirty
    appBarBack()
    expect(back).toHaveBeenCalledOnce()
  })
})

describe('RecipeEditor clearing refusals', () => {
  it('clears a field’s refusal as it is edited and keeps the other fields’', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Servings')).toHaveAttribute('aria-invalid', 'true')

    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'S' } })
    expect(screen.getByLabelText('Title')).not.toHaveAttribute('aria-invalid')
    expect(fieldError(fieldId.title)).toBeNull()
    expect(screen.getByLabelText('Servings')).toHaveAttribute('aria-invalid', 'true')
    expect(fieldError(fieldId.servings)).toHaveTextContent('Enter a whole number above zero.')
  })

  it("clears an Ingredient's quantity refusal as it is edited and keeps another Ingredient's", () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'S' } })
    for (let i = 0; i < 2; i++) fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    for (const n of [1, 2]) {
      fireEvent.input(field(`Ingredient ${n} name`), { target: { value: 'Salt' } })
      fireEvent.input(field(`Ingredient ${n} quantity`), { target: { value: 'x' } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(field('Ingredient 1 quantity')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Ingredient 2 quantity')).toHaveAttribute('aria-invalid', 'true')

    fireEvent.input(field('Ingredient 1 quantity'), { target: { value: '2' } })
    expect(field('Ingredient 1 quantity')).not.toHaveAttribute('aria-invalid')
    expect(field('Ingredient 2 quantity')).toHaveAttribute('aria-invalid', 'true')
  })

  it('clears "Enter a quantity, or clear the unit." when the Unit is cleared', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'S' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))
    fireEvent.input(field('Ingredient 1 name'), { target: { value: 'Salt' } })
    fireEvent.change(field('Ingredient 1 unit'), { target: { value: 'g' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(field('Ingredient 1 quantity')).toHaveAttribute('aria-invalid', 'true')

    fireEvent.change(field('Ingredient 1 unit'), { target: { value: '' } })
    expect(field('Ingredient 1 quantity')).not.toHaveAttribute('aria-invalid')
  })
})

describe('RecipeEditor save while offline', () => {
  const SAVED_OFFLINE = "Saved on this device. It will sync when you're back online."
  const OMELETTE = { id: recipes.recipeId('r1'), recipe: { title: 'Omelette', ingredients: [], prepSteps: [], steps: ['Whisk'] } } as RecipeEntry

  const renderEditor = (online: boolean, entry?: RecipeEntry) =>
    renderWithSnackbar(
      <ConnectivityProvider source={fakeConnectivity(online)}>
        <RecipeEditor store={fakeRecipeStore(entry ? [entry] : [])} itemsPort={itemsPort()} entry={entry} />
      </ConnectivityProvider>,
    )
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  afterEach(() => resetSnackbar())

  it('says the update is saved on this device', async () => {
    renderEditor(false, OMELETTE)
    fireEvent.input(field('Title'), { target: { value: 'Frittata' } })
    save()
    expect(await screen.findByText(SAVED_OFFLINE)).toBeInTheDocument()
  })

  it('says the same of a created Recipe', async () => {
    renderEditor(false)
    fireEvent.input(field('Title'), { target: { value: 'Frittata' } })
    save()
    expect(await screen.findByText(SAVED_OFFLINE)).toBeInTheDocument()
  })

  it('says nothing when the same save is made online', async () => {
    renderEditor(true, OMELETTE)
    fireEvent.input(field('Title'), { target: { value: 'Frittata' } })
    save()
    await act(() => new Promise((r) => setTimeout(r, 30)))
    expect(screen.queryByText(SAVED_OFFLINE)).not.toBeInTheDocument()
  })

  it('says nothing when the store refuses the save at once', async () => {
    const store = fakeRecipeStore([OMELETTE])
    vi.spyOn(store, 'update').mockRejectedValue(new Error('denied'))
    renderWithSnackbar(
      <ConnectivityProvider source={fakeConnectivity(false)}>
        <RecipeEditor store={store} itemsPort={itemsPort()} entry={OMELETTE} />
      </ConnectivityProvider>,
    )
    fireEvent.input(field('Title'), { target: { value: 'Frittata' } })
    save()
    await act(() => new Promise((r) => setTimeout(r, 30)))
    expect(screen.getByText('denied')).toBeInTheDocument()
    expect(screen.queryByText(SAVED_OFFLINE)).not.toBeInTheDocument()
  })

  it('says nothing when create rejects before any write', async () => {
    const store = fakeRecipeStore([])
    vi.spyOn(store, 'create').mockRejectedValue(new Error('no write'))
    renderWithSnackbar(
      <ConnectivityProvider source={fakeConnectivity(false)}>
        <RecipeEditor store={store} itemsPort={itemsPort()} />
      </ConnectivityProvider>,
    )
    fireEvent.input(field('Title'), { target: { value: 'Frittata' } })
    save()
    await act(() => new Promise((r) => setTimeout(r, 30)))
    expect(screen.getByText('no write')).toBeInTheDocument()
    expect(screen.queryByText(SAVED_OFFLINE)).not.toBeInTheDocument()
  })

  it('says nothing when the save is refused for being invalid', async () => {
    renderEditor(false)
    save()
    await act(() => new Promise((r) => setTimeout(r, 30)))
    expect(screen.queryByText(SAVED_OFFLINE)).not.toBeInTheDocument()
  })
})

describe.each(['Add Ingredient', 'Add Prep Step', 'Add Step'])('RecipeEditor %s button', (name) => {
  it('leads with a decorative plus icon before its label', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    const button = screen.getByRole('button', { name })
    const icon = button.firstElementChild
    expect(icon?.tagName.toLowerCase()).toBe('svg')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(button.textContent).toBe(name)
  })

  it('is a direct child of its editor section, where the start-alignment rule reaches it', () => {
    render(<RecipeEditor store={fakeRecipeStore()} itemsPort={itemsPort()} />)
    expect(screen.getByRole('button', { name }).parentElement).toHaveClass('editor-section')
  })
})
