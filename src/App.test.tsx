import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { core, recipes } from 'data-platform'
import { App } from './App.tsx'
import { fakeItemsPort } from './items/fake-items-port.ts'
import { fakeRecipeStore } from './recipes/fake-recipe-store.ts'
import { IngredientNotLinkableError, type Recipe, type RecipeEntry } from './recipes/recipe-store.ts'
import { catalogueReturnHref, cookRecipeHref, editRecipeHref, HOME_HREF, NEW_RECIPE_HREF, recipeHref } from './routes.ts'
import { ConnectivityProvider } from './connectivity/connectivity.tsx'
import { fakeConnectivity } from './connectivity/fake-connectivity.ts'
import { expectAlertBanner } from './test/alert-banner.ts'

const r1 = recipes.recipeId('r1')
const r2 = recipes.recipeId('r2')
const store = () =>
  fakeRecipeStore([
    { id: r1, recipe: { title: 'Omelette', ingredients: [], prepSteps: [], steps: ['Whisk'] } },
    { id: r2, recipe: { title: 'Pancakes', ingredients: [], prepSteps: [], steps: ['Flip'] } },
  ])

afterEach(async () => {
  resetSnackbar()
  location.hash = ''
  history.replaceState(null, '', location.pathname)
  // jsdom delivers hashchange asynchronously; let it land before the next test reads the history.
  await new Promise((r) => setTimeout(r, 30))
})

describe('App', () => {
  it('opens on the home screen', () => {
    render(<App recipeStore={fakeRecipeStore()} itemsPort={fakeItemsPort([])} />)
    expect(screen.getByRole('heading', { name: 'Makeable' })).toBeInTheDocument()
  })

  it('opens a Recipe directly from its URL, with an Edit button to its editor', () => {
    location.hash = recipeHref(r1)
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    expect(screen.getByRole('heading', { name: 'Omelette' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(location.hash).toBe(editRecipeHref(r1))
  })

  it('opens cook mode on Gather from the Cook button on the Recipe view', async () => {
    location.hash = recipeHref(r1)
    const withEggs = fakeRecipeStore([{ id: r1, recipe: { title: 'Omelette', ingredients: [{ name: 'Eggs' }], prepSteps: [], steps: ['Whisk'] } }])
    render(<App recipeStore={withEggs} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cook' }))
    expect(location.hash).toBe(cookRecipeHref(r1))
    expect(screen.getByRole('button', { name: 'Gather', pressed: true })).toBeInTheDocument()
  })

  it('switches "Want to make" on and off for a Recipe through the store, live', async () => {
    location.hash = recipeHref(r1)
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    const toggle = screen.getByRole('switch', { name: 'Want to make' })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Want to make' })).toBeChecked())
    fireEvent.click(screen.getByRole('switch', { name: 'Want to make' }))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Want to make' })).not.toBeChecked())
  })

  it('opens a Recipe from its link on Home, then its editor from the Edit button', async () => {
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('link', { name: 'Omelette' }))
    expect(await screen.findByRole('heading', { name: 'Omelette' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Omelette'))
  })

  it('opens the empty editor from the New Recipe button on Home', async () => {
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('button', { name: 'New Recipe' }))
    expect(await screen.findByRole('heading', { name: 'New Recipe' })).toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue('')
  })

  it('follows the URL as it changes, from Home to a Recipe', async () => {
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    await act(() => {
      location.hash = recipeHref(r1)
      fireEvent(window, new HashChangeEvent('hashchange'))
    })
    expect(screen.getByRole('heading', { name: 'Omelette' })).toBeInTheDocument()
  })

  it('edits the Recipe the URL names when it moves from one Recipe\'s editor to another\'s', async () => {
    location.hash = editRecipeHref(r1)
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    expect(screen.getByLabelText('Title')).toHaveValue('Omelette')
    await act(() => {
      location.hash = editRecipeHref(r2)
      fireEvent(window, new HashChangeEvent('hashchange'))
    })
    expect(screen.getByLabelText('Title')).toHaveValue('Pancakes')
  })

  it('says so when the Recipe at the URL does not exist', () => {
    location.hash = recipeHref(recipes.recipeId('nope'))
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    expect(screen.getByRole('alert')).toHaveTextContent('This Recipe does not exist.')
    expectAlertBanner(screen.getByRole('alert'))
    expect(screen.getByRole('banner')).toContainElement(screen.getByRole('button', { name: 'Back' }))
  })

  it('keeps the top app bar, with Back, when the Recipes cannot be loaded', () => {
    location.hash = recipeHref(r1)
    const failing = { ...store(), watch: (_onChange: unknown, onError?: (e: Error) => void) => (onError?.(new Error('permission-denied')), () => {}) }
    render(<App recipeStore={failing as never} itemsPort={fakeItemsPort([])} />)
    expect(screen.getByRole('alert')).toHaveTextContent('The Recipe could not be loaded.')
    expectAlertBanner(screen.getByRole('alert'), 'urgent')
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('alert'))
    expect(screen.getByRole('main')).toHaveClass('screen')
    expect(screen.getByRole('banner')).toContainElement(screen.getByRole('button', { name: 'Back' }))
  })

  it('opens the editor empty at the new-Recipe URL, and shows the Recipe once it is saved', async () => {
    location.hash = NEW_RECIPE_HREF
    render(<App recipeStore={fakeRecipeStore()} itemsPort={fakeItemsPort([])} />)
    expect(screen.getByRole('heading', { name: 'New Recipe' })).toBeInTheDocument()
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toMatch(/^#\/recipes\/fake-/))
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(await screen.findByRole('heading', { name: 'Pancakes' })).toBeInTheDocument()
  })

  it('goes back from a just-saved new Recipe to Home, not into the editor', async () => {
    location.hash = HOME_HREF
    render(<App recipeStore={fakeRecipeStore()} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('button', { name: 'New Recipe' }))
    fireEvent.input(await screen.findByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toMatch(/^#\/recipes\/fake-/))
    history.back()
    await waitFor(() => expect(location.hash).toBe(HOME_HREF))
  })

  it('goes back from a just-saved edit to Home, not into the editor', async () => {
    location.hash = HOME_HREF
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('link', { name: 'Omelette' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    await waitFor(() => expect(location.hash).toBe(editRecipeHref(r1)))
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    history.back()
    await waitFor(() => expect(location.hash).toBe(HOME_HREF))
  })

  it('goes back from a save made in an editor restored through Back to the editor to Home, with no duplicate Recipe entry', async () => {
    const inner = store()
    let refuse = true
    const flaky = { ...inner, update: (...args: Parameters<typeof inner.update>) => (refuse ? Promise.reject(new Error('Permission denied')) : inner.update(...args)) }
    location.hash = HOME_HREF
    render(<App recipeStore={flaky} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('link', { name: 'Omelette' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    await waitFor(() => expect(location.hash).toBe(editRecipeHref(r1)))
    fireEvent.input(await screen.findByLabelText('Title'), { target: { value: 'Frittata' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    fireEvent.click(await screen.findByRole('link', { name: 'Back to the editor' }))
    await waitFor(() => expect(location.hash).toBe(editRecipeHref(r1)))
    refuse = false
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    history.back()
    await waitFor(() => expect(location.hash).toBe(HOME_HREF))
  })

  it('goes back from an editor left without saving to the Recipe, and from there to Home', async () => {
    location.hash = HOME_HREF
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('link', { name: 'Omelette' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    await waitFor(() => expect(location.hash).toBe(editRecipeHref(r1)))
    history.back()
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    history.back()
    await waitFor(() => expect(location.hash).toBe(HOME_HREF))
  })

  it('returns to the new Recipe\'s view while the server has not acknowledged its write', async () => {
    const inner = fakeRecipeStore()
    // Like the real store offline: the id comes back once the write is issued; the server's
    // acknowledgement never arrives.
    const offline = {
      ...inner,
      async create(recipe: Parameters<typeof inner.create>[0]) {
        const id = await inner.create(recipe)
        void new Promise<void>(() => {})
        return id
      },
    }
    location.hash = NEW_RECIPE_HREF
    render(<App recipeStore={offline} itemsPort={fakeItemsPort([])} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toMatch(/^#\/recipes\/fake-/))
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(await screen.findByRole('heading', { name: 'Pancakes' })).toBeInTheDocument()
  })

  it('focuses Title when the editor opens at the new-Recipe URL', () => {
    location.hash = NEW_RECIPE_HREF
    render(<App recipeStore={fakeRecipeStore()} itemsPort={fakeItemsPort([])} />)
    expect(screen.getByLabelText('Title')).toHaveFocus()
  })

  it('focuses Title when a refused new Recipe is reopened in the editor', async () => {
    const refusing = fakeRecipeStore()
    refusing.refuseCreates(new Error('Permission denied'))
    location.hash = NEW_RECIPE_HREF
    render(<App recipeStore={refusing} itemsPort={fakeItemsPort([])} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toMatch(/^#\/recipes\/fake-/))
    fireEvent(window, new HashChangeEvent('hashchange'))
    fireEvent.click(await screen.findByRole('link', { name: 'Back to the editor' }))
    fireEvent(window, new HashChangeEvent('hashchange'))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Pancakes'))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveFocus())
  })

  it('reports a refused create on the view it navigated to, with a way back to the editor holding the new Recipe', async () => {
    const refusing = fakeRecipeStore()
    refusing.refuseCreates(new Error('Permission denied'))
    location.hash = NEW_RECIPE_HREF
    render(<App recipeStore={refusing} itemsPort={fakeItemsPort([])} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toMatch(/^#\/recipes\/fake-/))
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(await screen.findByText('Your new Recipe Pancakes was not saved: Permission denied')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Back to the editor' }))
    fireEvent(window, new HashChangeEvent('hashchange'))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Pancakes'))
    expect(screen.getByRole('heading', { name: 'New Recipe' })).toBeInTheDocument()
  })

  it('reports a refused create that arrives while another new Recipe is being written, keeping that form and offering the refused one', async () => {
    vi.useFakeTimers()
    try {
      const refusing = fakeRecipeStore()
      refusing.refuseCreates(new Error('Permission denied'))
      location.hash = NEW_RECIPE_HREF
      render(<App recipeStore={refusing} itemsPort={fakeItemsPort([])} />)
      fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
      await act(() => {
        fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      })
      // Leaving the dirty editor first takes its Back guard's history entry off, which the browser does asynchronously.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10)
      })
      expect(location.hash).toMatch(/^#\/recipes\/fake-/)
      await act(() => {
        location.hash = NEW_RECIPE_HREF
        fireEvent(window, new HashChangeEvent('hashchange'))
      })
      fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Waffles' } })

      await act(() => {
        vi.advanceTimersByTime(1)
      })

      expect(screen.getByText('Your new Recipe Pancakes was not saved: Permission denied')).toBeInTheDocument()
      expect(screen.getByLabelText('Title')).toHaveValue('Waffles')
      await act(() => {
        fireEvent.click(screen.getByRole('link', { name: 'Back to the editor' }))
      })
      expect(screen.getByLabelText('Title')).toHaveValue('Pancakes')
      expect(screen.queryByText(/was not saved/)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps every refused save listed, each with its own Back to the editor and Dismiss', async () => {
    const rejecting = { ...store(), update: () => Promise.reject(new Error('Permission denied')) }
    location.hash = editRecipeHref(r1)
    render(<App recipeStore={rejecting} itemsPort={fakeItemsPort([])} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Frittata' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent(window, new HashChangeEvent('hashchange'))
    await screen.findByText('Your edit to Frittata was not saved: Permission denied')
    location.hash = editRecipeHref(r2)
    fireEvent(window, new HashChangeEvent('hashchange'))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Pancakes'))
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Crepes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent(window, new HashChangeEvent('hashchange'))
    await screen.findByText('Your edit to Crepes was not saved: Permission denied')
    expect(screen.getByText('Your edit to Frittata was not saved: Permission denied')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Back to the editor' })).toHaveLength(2)
    expect(screen.getAllByRole('alert')).toHaveLength(2)

    fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0]!)
    expect(screen.queryByText(/Frittata was not saved/)).not.toBeInTheDocument()
    expect(screen.getByText('Your edit to Crepes was not saved: Permission denied')).toBeInTheDocument()
  })

  async function refuseTwoCreates() {
    const refusing = fakeRecipeStore()
    refusing.refuseCreates(new Error('Permission denied'))
    // The previous test's hash reset fires its hashchange after a tick.
    await new Promise((resolve) => setTimeout(resolve, 0))
    render(<App recipeStore={refusing} itemsPort={fakeItemsPort([])} />)
    for (const title of ['Pancakes', 'Waffles']) {
      location.hash = NEW_RECIPE_HREF
      fireEvent(window, new HashChangeEvent('hashchange'))
      fireEvent.input(screen.getByLabelText('Title'), { target: { value: title } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(location.hash).toMatch(/^#\/recipes\/fake-/))
      fireEvent(window, new HashChangeEvent('hashchange'))
      await screen.findByText(`Your new Recipe ${title} was not saved: Permission denied`)
    }
  }

  it('restores one of several refused creates, leaving the others listed', async () => {
    await refuseTwoCreates()
    fireEvent.click(screen.getAllByRole('link', { name: 'Back to the editor' })[1]!)
    location.hash = NEW_RECIPE_HREF
    fireEvent(window, new HashChangeEvent('hashchange'))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Waffles'))
    expect(screen.getByText('Your new Recipe Pancakes was not saved: Permission denied')).toBeInTheDocument()
    expect(screen.queryByText(/Waffles was not saved/)).not.toBeInTheDocument()
  })

  it('does not reopen a held create on the next visit after a modified click on its link', async () => {
    await refuseTwoCreates()
    fireEvent.click(screen.getAllByRole('link', { name: 'Back to the editor' })[1]!, { ctrlKey: true })
    location.hash = NEW_RECIPE_HREF
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(screen.getByLabelText('Title')).toHaveValue('')
  })

  it('keeps both refused edits of one Recipe listed when two saves are in flight, and reopens the editor on the latest', async () => {
    const refusals: Array<(error: Error) => void> = []
    const pending = {
      ...store(),
      update: () => new Promise<void>((_, reject) => refusals.push(reject)),
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
    render(<App recipeStore={pending} itemsPort={fakeItemsPort([])} />)
    for (const title of ['Frittata', 'Quiche']) {
      location.hash = editRecipeHref(r1)
      fireEvent(window, new HashChangeEvent('hashchange'))
      fireEvent.input(screen.getByLabelText('Title'), { target: { value: title } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      fireEvent(window, new HashChangeEvent('hashchange'))
    }
    await act(() => {
      for (const refuse of refusals) refuse(new Error('Permission denied'))
    })
    await screen.findByText('Your edit to Quiche was not saved: Permission denied')
    expect(screen.getByText('Your edit to Frittata was not saved: Permission denied')).toBeInTheDocument()
    location.hash = editRecipeHref(r1)
    fireEvent(window, new HashChangeEvent('hashchange'))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Quiche'))
    expect(screen.getByText('Your edit to Frittata was not saved: Permission denied')).toBeInTheDocument()
    expect(screen.queryByText(/Quiche was not saved/)).not.toBeInTheDocument()
  })

  it('keeps a refused create listed when a later edit is refused', async () => {
    const refusing = fakeRecipeStore([
      { id: r1, recipe: { title: 'Omelette', ingredients: [], prepSteps: [], steps: ['Whisk'] } },
    ])
    refusing.refuseCreates(new Error('Permission denied'))
    const rejecting = { ...refusing, update: () => Promise.reject(new Error('Offline')) }
    vi.useFakeTimers()
    try {
      location.hash = NEW_RECIPE_HREF
      render(<App recipeStore={rejecting} itemsPort={fakeItemsPort([])} />)
      fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Pancakes' } })
      await act(() => {
        fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      })
      await act(() => {
        location.hash = editRecipeHref(r1)
        fireEvent(window, new HashChangeEvent('hashchange'))
      })
      fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Frittata' } })
      await act(() => {
        fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      })
      await act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(screen.getByText('Your new Recipe Pancakes was not saved: Permission denied')).toBeInTheDocument()
      expect(screen.getByText('Your edit to Frittata was not saved: Offline')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('opens the editor on the Recipe at its edit URL, and saving returns to its view', async () => {
    location.hash = editRecipeHref(r1)
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    expect(screen.getByLabelText('Title')).toHaveValue('Omelette')
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Frittata' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(await screen.findByRole('heading', { name: 'Frittata' })).toBeInTheDocument()
  })

  it('reports a rejected edit on the view it navigated to, with a way back to the editor holding the edit', async () => {
    const rejecting = { ...store(), update: () => Promise.reject(new Error('Permission denied')) }
    location.hash = editRecipeHref(r1)
    render(<App recipeStore={rejecting} itemsPort={fakeItemsPort([])} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Frittata' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your edit to Frittata was not saved: Permission denied')
    expect(await screen.findByRole('heading', { name: 'Omelette' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Back to the editor' }))
    fireEvent(window, new HashChangeEvent('hashchange'))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Frittata'))
  })

  it('keeps a rejected edit of one Recipe when another Recipe is saved', async () => {
    const rejectingFirst = {
      ...store(),
      update: (id: typeof r1) => (id === r1 ? Promise.reject(new Error('Permission denied')) : Promise.resolve()),
    }
    location.hash = editRecipeHref(r1)
    render(<App recipeStore={rejectingFirst} itemsPort={fakeItemsPort([])} />)
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Frittata' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your edit to Frittata was not saved')
    location.hash = editRecipeHref(r2)
    fireEvent(window, new HashChangeEvent('hashchange'))
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Pancakes'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your edit to Frittata was not saved')
  })

  it('replaces the editor of a deleted Recipe in the history, so Back does not reopen it', async () => {
    location.hash = HOME_HREF
    location.hash = editRecipeHref(r1)
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    await new Promise((r) => setTimeout(r, 30))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))
    expect(location.hash).toBe(HOME_HREF)
    history.back()
    await new Promise((r) => setTimeout(r, 30))
    expect(location.hash).not.toBe(editRecipeHref(r1))
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(screen.queryByRole('button', { name: 'Delete Recipe' })).not.toBeInTheDocument()
  })

  it('does not leave the deleted Recipe\'s view, "not found", behind Home when the editor was opened from it', async () => {
    location.hash = HOME_HREF
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('link', { name: 'Omelette' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    await waitFor(() => expect(location.hash).toBe(editRecipeHref(r1)))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Recipe' }))
    await waitFor(() => expect(location.hash).toBe(HOME_HREF))
    history.back()
    await new Promise((r) => setTimeout(r, 50))
    expect(location.hash).not.toBe(recipeHref(r1))
    expect(location.hash).not.toBe(editRecipeHref(r1))
    expect(screen.queryByText(/not found/i)).not.toBeInTheDocument()
  })

  it('reports a failed delete and a failed Undo on the snackbar, which outlives the editor', async () => {
    const failing = {
      ...store(),
      softDelete: () => Promise.reject(new Error('Permission denied')),
      restore: () => Promise.reject(new Error('Offline')),
    }
    location.hash = editRecipeHref(r1)
    render(<App recipeStore={failing} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))
    expect(await screen.findByText('Omelette was not deleted: Permission denied')).toBeInTheDocument()
  })

  it('goes Home at once when a Recipe is deleted, with its Undo there, and Undo restores it', async () => {
    location.hash = editRecipeHref(r1)
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Recipe' }))
    expect(location.hash).toBe(HOME_HREF)
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(screen.queryByRole('button', { name: 'Delete Recipe' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Deleted Omelette')
    expect(screen.queryByRole('link', { name: /Omelette/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('link', { name: /Omelette/ })).toBeInTheDocument()
  })
})

describe('App returning from the Catalogue', () => {
  const unlinked = () =>
    fakeRecipeStore([
      {
        id: r1,
        recipe: { title: 'Omelette', ingredients: [{ name: 'Egg', itemId: core.itemId('egg') }, { name: 'Salt', assumed: true }, { name: 'Chive' }], prepSteps: [], steps: ['Whisk'] },
      },
    ])
  // Reloading the URL the return left behind: a fresh page has no snackbar, and must not raise the same one again.
  const expectNoSnackbarOnReload = async (unmount: () => void, store: ReturnType<typeof fakeRecipeStore>, text: string) => {
    unmount()
    resetSnackbar()
    render(<App recipeStore={store} itemsPort={fakeItemsPort([])} />)
    await screen.findAllByRole('heading')
    await act(async () => {})
    expect(screen.queryByText(text)).toBeNull()
  }
  const saved = (s: ReturnType<typeof fakeRecipeStore>) => {
    let entries: readonly RecipeEntry[] = []
    s.watch((e) => (entries = e))()
    return entries[0].recipe.ingredients
  }

  it('links the Ingredient to the returned Item, saves the Recipe and shows it', async () => {
    const s = unlinked()
    history.replaceState(null, '', `${location.pathname}?itemId=chives`)
    location.hash = catalogueReturnHref(r1, 2, 'Chive')
    render(<App recipeStore={s} itemsPort={fakeItemsPort([])} />)

    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    expect(saved(s)).toEqual([{ name: 'Egg', itemId: 'egg' }, { name: 'Salt', assumed: true }, { name: 'Chive', itemId: 'chives' }])
    expect(location.search).toBe('')
  })

  it.each([
    ['that linked', '?itemId=chives'],
    ['without an Item id', ''],
  ])('leaves the Recipe on Back after a return %s, never re-entering the return', async (_what, query) => {
    location.hash = HOME_HREF
    await new Promise((r) => setTimeout(r, 30))
    history.pushState(null, '', `${location.pathname}${query}${catalogueReturnHref(r1, 2, 'Chive')}`)
    render(<App recipeStore={unlinked()} itemsPort={fakeItemsPort([])} />)
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))

    history.back()
    await waitFor(() => expect(location.hash).toBe(HOME_HREF))
    await new Promise((r) => setTimeout(r, 50))
    expect(location.hash).toBe(HOME_HREF)
  })

  it('leaves the return on Back too when it exits without an Item id for a Recipe that does not exist', async () => {
    location.hash = editRecipeHref(r1)
    await new Promise((r) => setTimeout(r, 30))
    history.pushState(null, '', `${location.pathname}${catalogueReturnHref(recipes.recipeId('gone'), 0, 'Chive')}`)
    render(<App recipeStore={unlinked()} itemsPort={fakeItemsPort([])} />)
    await waitFor(() => expect(location.hash).toBe(HOME_HREF))

    history.back()
    await waitFor(() => expect(location.hash).toBe(editRecipeHref(r1)))
    await new Promise((r) => setTimeout(r, 50))
    expect(location.hash).toBe(editRecipeHref(r1))
  })

  it.each([
    ['an Assumed Ingredient', 1, 'Salt'],
    ['an Ingredient already linked', 0, 'Egg'],
    ['a line that is no longer called that', 2, 'Parsley'],
    ['a position the Recipe no longer has', 7, 'Chive'],
  ])('changes nothing, and says so, when the return is for %s', async (_what, index, name) => {
    const s = unlinked()
    const before = saved(s)
    const link = vi.spyOn(s, 'linkIngredient')
    history.replaceState(null, '', `${location.pathname}?itemId=new-item`)
    location.hash = catalogueReturnHref(r1, index, name)
    render(<App recipeStore={s} itemsPort={fakeItemsPort([])} />)

    const alert = await screen.findByRole('alert')
    expectAlertBanner(alert)
    expect(alert.textContent).toContain('new-item')
    expect(within(alert).getByRole('link', { name: 'Back to the Recipe' })).toHaveAttribute('href', recipeHref(r1))
    await expect(link.mock.results[0]?.value).rejects.toBeInstanceOf(IngredientNotLinkableError)
    expect(saved(s)).toEqual(before)
    expect(location.search).toBe('')
  })

  it('drops the Bought mark of the linked Ingredient when no Unlinked Ingredient of that name remains', async () => {
    const s = fakeRecipeStore([{ id: r1, recipe: { title: 'Omelette', ingredients: [{ name: 'Chive' }], prepSteps: [], steps: ['Whisk'], wanted: true, boughtIngredients: { Chive: true } } }])
    history.replaceState(null, '', `${location.pathname}?itemId=chives`)
    location.hash = catalogueReturnHref(r1, 0, 'Chive')
    render(<App recipeStore={s} itemsPort={fakeItemsPort([])} />)

    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    let recipe: Recipe | undefined
    s.watch((e) => (recipe = e[0]?.recipe))()
    expect(recipe?.ingredients).toEqual([{ name: 'Chive', itemId: 'chives' }])
    expect(recipe?.boughtIngredients).toBeUndefined()
  })

  it('clears the returned Item id when the Recipe does not exist, and says which Item was not linked', async () => {
    history.replaceState(null, '', `${location.pathname}?itemId=new-item`)
    location.hash = catalogueReturnHref(recipes.recipeId('gone'), 0, 'Chive')
    render(<App recipeStore={unlinked()} itemsPort={fakeItemsPort([])} />)

    const alert = await screen.findByRole('alert')
    expectAlertBanner(alert)
    expect(alert.textContent).toContain('new-item')
    expect(within(alert).getByRole('link', { name: 'Back to Recipes' })).toHaveAttribute('href', HOME_HREF)
    expect(location.search).toBe('')
  })

  it('keeps the Item id in the URL and names the Item when the save is refused', async () => {
    const s = unlinked()
    vi.spyOn(s, 'linkIngredient').mockRejectedValue(new Error('offline'))
    history.replaceState(null, '', `${location.pathname}?itemId=chives`)
    location.hash = catalogueReturnHref(r1, 2, 'Chive')
    render(<App recipeStore={s} itemsPort={fakeItemsPort([])} />)

    const alert = (await screen.findByRole('alert')).textContent
    expect(alert).toContain('chives')
    expect(alert).toContain('offline')
    expect(location.search).toBe('?itemId=chives')
  })

  it('changes nothing when it returns without an Item id', async () => {
    const s = unlinked()
    const link = vi.spyOn(s, 'linkIngredient')
    location.hash = catalogueReturnHref(r1, 2, 'Chive')
    const { unmount } = render(<App recipeStore={s} itemsPort={fakeItemsPort([])} />)

    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    expect(link).not.toHaveBeenCalled()
    expect(saved(s)[2]).toEqual({ name: 'Chive' })
    await expectNoSnackbarOnReload(unmount, s, 'Nothing was added to the Catalogue.')
  })

  it.each([
    ['names the Item when the watched Items know it', [{ id: core.itemId('chives'), name: 'Fresh chives', state: 'enough' as const, deleted: false }], 'Chive linked to Fresh chives'],
    ['calls it the new Item when they do not', [], 'Chive linked to the new Item'],
  ])('%s, in one snackbar on the Recipe view, gone on reload', async (_what, items, text) => {
    history.replaceState(null, '', `${location.pathname}?itemId=chives`)
    location.hash = catalogueReturnHref(r1, 2, 'Chive')
    const store = unlinked()
    const { unmount } = render(<App recipeStore={store} itemsPort={fakeItemsPort(items)} />)

    await screen.findByRole('heading', { name: 'Omelette' })
    expect(await screen.findAllByText(text)).toHaveLength(1)
    expect(location.search).toBe('')
    await expectNoSnackbarOnReload(unmount, store, text)
  })

  it('says nothing was added, once, on the Recipe view when it returns without an Item id', async () => {
    location.hash = catalogueReturnHref(r1, 2, 'Chive')
    const store = unlinked()
    const { unmount } = render(<App recipeStore={store} itemsPort={fakeItemsPort([])} />)

    await screen.findByRole('heading', { name: 'Omelette' })
    expect(await screen.findAllByText('Nothing was added to the Catalogue.')).toHaveLength(1)
    expect(location.hash).toBe(recipeHref(r1))
    await expectNoSnackbarOnReload(unmount, store, 'Nothing was added to the Catalogue.')
  })

  it('says nothing was added on Home when the Recipe is gone', async () => {
    location.hash = catalogueReturnHref(recipes.recipeId('gone'), 0, 'Chive')
    const store = unlinked()
    const { unmount } = render(<App recipeStore={store} itemsPort={fakeItemsPort([])} />)

    await waitFor(() => expect(location.hash).toBe(HOME_HREF))
    expect(await screen.findAllByText('Nothing was added to the Catalogue.')).toHaveLength(1)
    await expectNoSnackbarOnReload(unmount, store, 'Nothing was added to the Catalogue.')
  })
})

describe('App Add to Catalogue from the Recipe view', () => {
  it('hands off from the view and the returned Item links the Ingredient', async () => {
    const s = fakeRecipeStore([{ id: r1, recipe: { title: 'Omelette', ingredients: [{ name: 'Chive' }], prepSteps: [], steps: ['Whisk'] } }])
    location.hash = recipeHref(r1)
    render(<App recipeStore={s} itemsPort={fakeItemsPort([])} />)

    const link = await screen.findByRole('link', { name: 'Add Chive to Catalogue' })
    const handOff = new URL(link.getAttribute('href')!, location.origin)
    const back = new URL(new URLSearchParams(handOff.hash.split('?')[1]).get('return')!)
    expect(handOff.pathname).toBe('/home-catalogue/')
    expect(back.hash).toBe(catalogueReturnHref(r1, 0, 'Chive'))

    history.replaceState(null, '', `${location.pathname}?itemId=chives`)
    location.hash = back.hash
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
    let entries: readonly RecipeEntry[] = []
    s.watch((e) => (entries = e))()
    expect(entries[0].recipe.ingredients).toEqual([{ name: 'Chive', itemId: 'chives' }])
  })
})

describe('App Recipe view loading and Retry', () => {
  it('shows the app bar with Back and a progressbar until the Recipes and the Items have arrived', () => {
    location.hash = recipeHref(r1)
    render(<App recipeStore={store()} itemsPort={fakeItemsPort([], { neverDelivers: true })} />)
    expect(within(screen.getByRole('banner')).getByRole('heading', { name: 'Recipe' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toContainElement(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Omelette' })).toBeNull()
  })

  it('Retry starts new watches, shows loading, then the Recipe when they deliver', async () => {
    location.hash = recipeHref(r1)
    const recipeStore = store()
    const port = fakeItemsPort([])
    render(<App recipeStore={recipeStore} itemsPort={port} />)
    await act(() => recipeStore.failWatches(new Error('permission-denied')))
    vi.spyOn(port, 'watchItems').mockImplementationOnce(() => () => {})
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Retry' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(screen.getByRole('banner')).toContainElement(screen.getByRole('button', { name: 'Back' }))
  })

  it('shows the Recipe after Retry once the new watches deliver', async () => {
    location.hash = recipeHref(r1)
    const recipeStore = store()
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    await act(() => recipeStore.failWatches(new Error('permission-denied')))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Omelette' })).toBeInTheDocument()
  })

  it('Retry after the Items watch failed watches both the Recipes and the Items again', async () => {
    location.hash = recipeHref(r1)
    const recipeStore = store()
    const port = fakeItemsPort([])
    render(<App recipeStore={recipeStore} itemsPort={port} />)
    await act(() => port.failWatches(new Error('permission-denied')))
    expect(screen.getByRole('alert')).toHaveTextContent('The Recipe could not be loaded.')
    const recipeWatch = vi.spyOn(recipeStore, 'watch')
    const itemsWatch = vi.spyOn(port, 'watchItems')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(recipeWatch).toHaveBeenCalledTimes(1)
    expect(itemsWatch).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('heading', { name: 'Omelette' })).toBeInTheDocument()
  })

  it('shows the failure banner again when Retry fails again', async () => {
    location.hash = recipeHref(r1)
    const recipeStore = store()
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    await act(() => recipeStore.failWatches(new Error('permission-denied')))
    vi.spyOn(recipeStore, 'watch').mockImplementation((_change, onError) => (onError?.(new Error('again')), () => {}))
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('The Recipe could not be loaded.')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})

describe('App Edit Recipe loading and Retry', () => {
  it('shows the Edit Recipe app bar with Back and a progressbar until the Recipes have arrived', () => {
    location.hash = editRecipeHref(r1)
    const recipeStore = { ...store(), watch: () => () => {} }
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    expect(within(screen.getByRole('banner')).getByRole('heading', { name: 'Edit Recipe' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toContainElement(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })

  it('Retry on a load failure shows the editor once the new watch delivers', async () => {
    location.hash = editRecipeHref(r1)
    const recipeStore = store()
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    await act(() => recipeStore.failWatches(new Error('permission-denied')))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByLabelText('Title')).toHaveValue('Omelette')
  })

  it('Retry shows the loading state until the new watch delivers', async () => {
    location.hash = editRecipeHref(r1)
    const recipeStore = store()
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    await act(() => recipeStore.failWatches(new Error('permission-denied')))
    vi.spyOn(recipeStore, 'watch').mockImplementationOnce(() => () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(within(screen.getByRole('banner')).getByRole('heading', { name: 'Edit Recipe' })).toBeInTheDocument()
  })

  it('shows the failure banner again when Retry fails again', async () => {
    location.hash = editRecipeHref(r1)
    const recipeStore = store()
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    await act(() => recipeStore.failWatches(new Error('permission-denied')))
    vi.spyOn(recipeStore, 'watch').mockImplementation((_change, onError) => (onError?.(new Error('again')), () => {}))
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('The Recipe could not be loaded.')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})

describe('App Catalogue return loading and Retry', () => {
  const never = () => ({ ...store(), watch: () => () => {} })

  it('shows the app bar with Back and a progressbar until the Recipes have arrived', () => {
    location.hash = catalogueReturnHref(r1, 0, 'Egg')
    render(<App recipeStore={never()} itemsPort={fakeItemsPort([])} />)
    expect(within(screen.getByRole('banner')).getByRole('heading', { name: 'Recipe' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toContainElement(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })

  it('offers Retry on a load failure, and carries on to the Recipe once the new watch delivers', async () => {
    location.hash = catalogueReturnHref(r1, 0, 'Egg')
    const recipeStore = store()
    const real = recipeStore.watch
    vi.spyOn(recipeStore, 'watch').mockImplementationOnce((_change, onError) => (onError?.(new Error('denied')), () => {}))
    vi.spyOn(recipeStore, 'watch').mockImplementation(real)
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(location.hash).toBe(recipeHref(r1)))
  })

  it('Retry shows the loading state until the new watch delivers', async () => {
    location.hash = catalogueReturnHref(r1, 0, 'Egg')
    const recipeStore = store()
    vi.spyOn(recipeStore, 'watch')
      .mockImplementationOnce((_change, onError) => (onError?.(new Error('denied')), () => {}))
      .mockImplementationOnce(() => () => {})
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })

  it('shows the failure banner again when Retry fails again', async () => {
    location.hash = catalogueReturnHref(r1, 0, 'Egg')
    const recipeStore = store()
    vi.spyOn(recipeStore, 'watch').mockImplementation((_change, onError) => (onError?.(new Error('denied')), () => {}))
    render(<App recipeStore={recipeStore} itemsPort={fakeItemsPort([])} />)
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('The Recipe could not be loaded.')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})

describe('App offline banner', () => {
  const OFFLINE = "You're offline. Changes are saved on this device and sync when you're back online."
  const hashes = [HOME_HREF, recipeHref(r1), editRecipeHref(r1), NEW_RECIPE_HREF, catalogueReturnHref(r1, 0, 'Egg')]

  it.each(hashes)('shows on %s while offline and goes when back online', (hash) => {
    location.hash = hash
    const connectivity = fakeConnectivity(false)
    render(
      <ConnectivityProvider source={connectivity}>
        <App recipeStore={store()} itemsPort={fakeItemsPort([])} />
      </ConnectivityProvider>,
    )
    const banner = screen.getByText(OFFLINE).closest('.ui-alert-banner') as HTMLElement
    expectAlertBanner(banner, 'advisory')
    act(() => connectivity.set(true))
    expect(screen.queryByText(OFFLINE)).not.toBeInTheDocument()
    act(() => connectivity.set(false))
    expect(screen.getByText(OFFLINE)).toBeInTheDocument()
  })

  it('is absent while online', () => {
    render(
      <ConnectivityProvider source={fakeConnectivity(true)}>
        <App recipeStore={store()} itemsPort={fakeItemsPort([])} />
      </ConnectivityProvider>,
    )
    expect(screen.queryByText(OFFLINE)).not.toBeInTheDocument()
  })

  it('does not refuse "Want to make" while offline', async () => {
    location.hash = recipeHref(r1)
    render(
      <ConnectivityProvider source={fakeConnectivity(false)}>
        <App recipeStore={store()} itemsPort={fakeItemsPort([])} />
      </ConnectivityProvider>,
    )
    fireEvent.click(screen.getByRole('switch', { name: 'Want to make' }))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Want to make' })).toBeChecked())
  })
  it('does not refuse "Actually out" while offline', async () => {
    location.hash = recipeHref(r1)
    const egg = core.itemId('egg')
    const recipeStore = fakeRecipeStore([
      { id: r1, recipe: { title: 'Omelette', ingredients: [{ name: 'Egg', itemId: egg }], prepSteps: [], steps: ['Whisk'] } },
    ])
    const itemsPort = fakeItemsPort([{ id: egg, name: 'Egg', state: 'enough', deleted: false }])
    render(
      <ConnectivityProvider source={fakeConnectivity(false)}>
        <App recipeStore={recipeStore} itemsPort={itemsPort} />
      </ConnectivityProvider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Mark Egg as out' }))
    await waitFor(() => expect(itemsPort.stateHistory(egg)).toEqual(['out']))
  })
})
