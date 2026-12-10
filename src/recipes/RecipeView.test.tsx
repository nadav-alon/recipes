import { act, render, screen, waitFor, within } from '@testing-library/preact'
import { fireEvent } from '@testing-library/preact'
import { useEffect, useState } from 'preact/hooks'
import { afterEach, describe, expect, it } from 'vitest'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { recipes, type core } from 'data-platform'
import { ConnectivityProvider } from '../connectivity/connectivity.tsx'
import { fakeConnectivity } from '../connectivity/fake-connectivity.ts'
import { fakeItemsPort,type FakeItemsPort } from '../items/fake-items-port.ts'
import type { WatchedItem } from '../items/items-port.ts'
import { addToCatalogueHref } from '../routes.ts'
import { writeTicks } from '../cook/cook-ticks.ts'
import { RecipeView } from './RecipeView.tsx'
import type { ItemsById } from './makeability.ts'
import { expectAlertBanner } from '../test/alert-banner.ts'

const id = (value: string) => value as core.ItemId
const rid = recipes.recipeId('r1')
const noop = async () => {}
/** The props every render needs but most tests do not exercise. */
const defaults = { editHref: '#/edit', cookHref: '#/cook', onSetWanted: noop }

const items: ItemsById = new Map([
  [id('flour'), { name: 'flour', state: 'enough' }],
  [id('milk'), { name: 'milk', state: 'running low' }],
  [id('eggs'), { name: 'eggs', state: 'out' }],
  [id('gone'), { name: 'gone', state: 'enough', deletedAt: { seconds: 1, nanoseconds: 0 } }],
])

function recipe(fields: Partial<recipes.Recipe> = {}): recipes.Recipe {
  return { title: 'Pancakes', ingredients: [], prepSteps: [], steps: [], ...fields }
}

function line(name: string): HTMLElement {
  return screen.getByText(name, { selector: '.ui-list-row__headline' }).closest('li')!
}

function expectBefore(first: HTMLElement, second: HTMLElement): void {
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
}

describe('RecipeView ingredients', () => {
  it('shows each Ingredient with its quantity, unit and prep note', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({
          ingredients: [{ name: 'Flour', itemId: id('flour'), quantity: 200, unit: 'g', prepNote: 'sifted' }],
        })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    expect(line('Flour')).toHaveTextContent('200 g')
    expect(line('Flour')).toHaveTextContent('sifted')
    expect(line('Flour').querySelector('.ingredient-flag')).toBeNull()
  })

  it.each([
    [3, 'piece', '3 pieces'],
    [2, 'cup', '2 cups'],
    [0.5, 'cup', '½ cup'],
    [1.5, 'cup', '1½ cups'],
    [0.55, 'cup', '0.55 cup'],
    [0.25, 'cup', '¼ cup'],
    [0.125, 'cup', '⅛ cup'],
    [1.875, 'cup', '1⅞ cups'],
    [0.75, 'cup', '¾ cup'],
    [0.375, 'cup', '⅜ cup'],
    [2.625, 'cup', '2⅝ cups'],
    [1 / 3, 'cup', '⅓ cup'],
    [2 + 2 / 3, 'cup', '2⅔ cups'],
    [1, 'piece', '1 piece'],
    [1, 'cup', '1 cup'],
    [500, 'g', '500 g'],
    [2, 'tbsp', '2 tbsp'],
    [2, 'ml', '2 ml'],
    [0, 'cup', '0 cups'],
  ] as const)('writes %s %s as "%s"', (quantity, unit, text) => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Thing', quantity, unit }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(within(line('Thing')).getByText(text)).toBeInTheDocument()
  })

  it('writes an amount with no unit as the quantity alone', () => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Thing', quantity: 3 }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(line('Thing')).toHaveTextContent('3')
    expect(line('Thing')).not.toHaveTextContent(/\b3 \w/)
  })

  it('names the Item in the headline, as Home does, where its name differs from the Ingredient', () => {
    const named: ItemsById = new Map([[id('tomatoes'), { name: 'Tomatoes', state: 'enough' }]])
    render(
      <RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Tom', itemId: id('tomatoes'), quantity: 2, unit: 'piece', prepNote: 'sliced' }, { name: 'tomatoes', itemId: id('tomatoes') }] })} items={named} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    const supporting = (row: HTMLElement) => row.querySelector('.ui-list-row__supporting')
    expect(supporting(line('Tom (Item: Tomatoes)'))?.textContent).toBe('2 pieces, sliced')
    expect(line('tomatoes')).not.toHaveTextContent('Item:')
    expect(supporting(line('tomatoes'))).toBeNull()
  })

  it('flags an Unlinked Ingredient as not in the Catalogue', () => {
    render(<RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Salt' }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(within(line('Salt')).getByText('Not in the Catalogue')).toHaveClass('ingredient-flag--missing')
  })

  it('flags an Ingredient whose Item is out as Missing', () => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Eggs', itemId: id('eggs') }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(within(line('Eggs')).getByText('Out')).toHaveClass('ingredient-flag--missing')
  })

  it('flags an Ingredient whose Item the Catalogue deleted as Missing', () => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Old', itemId: id('gone') }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(within(line('Old')).getByText('Deleted in the Catalogue')).toHaveClass('ingredient-flag--missing')
    expect(line('Old')).not.toHaveTextContent('gone')
  })

  it('sets the flag apart from the amount and prep note', () => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Eggs', itemId: id('eggs'), quantity: 2, unit: 'piece', prepNote: 'beaten' }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(within(line('Eggs')).getByText('Out')).toHaveClass('ingredient-flag')
    expect(within(line('Eggs')).getByText('2 pieces, beaten')).toBeInTheDocument()
  })

  it('marks a Missing flag as an error, Running low as a warning and Assumed as neither', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ ingredients: [{ name: 'Eggs', itemId: id('eggs') }, { name: 'Milk', itemId: id('milk') }, { name: 'Water', assumed: true }] })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    expect(within(line('Eggs')).getByText('Out')).toHaveClass('ingredient-flag--missing')
    expect(within(line('Milk')).getByText('Running low')).toHaveClass('ingredient-flag--running-low')
    expect(within(line('Water')).getByText('Assumed')).toHaveClass('ingredient-flag--assumed')
  })

  it('flags an Ingredient whose Item is running low', () => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Milk', itemId: id('milk') }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(line('Milk')).toHaveTextContent('Running low')
    expect(line('Milk')).not.toHaveTextContent('Missing')
  })

  it('shows a bought Unlinked Ingredient of a Wanted Recipe as Bought, not Missing', () => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ wanted: true, boughtIngredients: { Salt: true }, ingredients: [{ name: 'Salt' }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(within(line('Salt')).getByText('Bought')).toHaveClass('ingredient-flag--bought')
    expect(line('Salt')).not.toHaveTextContent('Not in the Catalogue')
  })

  it('still offers Add to Catalogue on a Bought Ingredient', () => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ wanted: true, boughtIngredients: { Salt: true }, ingredients: [{ name: 'Salt' }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(screen.getByRole('link', { name: 'Add Salt to Catalogue' })).toBeInTheDocument()
  })

  it('flags an Assumed Ingredient', () => {
    render(
      <RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Water', assumed: true }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(line('Water')).toHaveTextContent('Assumed')
  })
})

describe('RecipeView sections', () => {
  it('shows Prep Steps as their own section before the Steps', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ prepSteps: ['Sift the flour'], steps: ['Whisk', 'Fry'] })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    const prep = screen.getByRole('heading', { name: 'Prep Steps' })
    const steps = screen.getByRole('heading', { name: 'Steps' })
    expectBefore(prep, steps)
    expect(screen.getByText('Sift the flour')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((el) => el.textContent)).toEqual(['Sift the flour', 'Whisk', 'Fry'])
  })

  it('lists Steps as an ordered list of plain list entries, not ListRows', () => {
    const { container } = render(
      <RecipeView recipeId={rid} recipe={recipe({ prepSteps: ['Sift'], steps: ['Fry'] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />,
    )
    expect(container.querySelectorAll('ol.step-list')).toHaveLength(2)
    expect(container.querySelector('.step-list .ui-list-row')).toBeNull()
  })

  it('renders a step saved with a newline with that newline in its text, for the stylesheet to show as a break', () => {
    render(<RecipeView recipeId={rid} recipe={recipe({ steps: ['Boil\nthen simmer'] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.getByRole('listitem').textContent).toBe('Boil\nthen simmer')
  })

  it('heads the Ingredients above the list, before the Prep Steps', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ ingredients: [{ name: 'Flour', itemId: id('flour') }], prepSteps: ['Sift'], steps: ['Fry'] })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    const heading = screen.getByRole('heading', { name: 'Ingredients' })
    expect(heading.tagName).toBe('H2')
    expectBefore(heading, line('Flour'))
    expectBefore(heading, screen.getByRole('heading', { name: 'Prep Steps' }))
  })

  it("heads each section with the kit's SectionHeading", () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ ingredients: [{ name: 'Flour', itemId: id('flour') }], prepSteps: ['Sift'], steps: ['Fry'], notes: 'Rest it' })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    for (const name of ['Ingredients', 'Prep Steps', 'Steps', 'Notes']) {
      expect(screen.getByRole('heading', { name })).toHaveClass('ui-section-heading')
    }
  })

  it('leaves out the Ingredients section when there are none', () => {
    render(<RecipeView recipeId={rid} recipe={recipe({ steps: ['Fry'] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.queryByRole('heading', { name: 'Ingredients' })).toBeNull()
  })

  it('leaves out the Steps section when there are none', () => {
    render(<RecipeView recipeId={rid} recipe={recipe({ prepSteps: ['Sift'] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.queryByRole('heading', { name: 'Steps' })).toBeNull()
  })

  it('leaves out the Prep Steps section when there are none', () => {
    render(<RecipeView recipeId={rid} recipe={recipe({ steps: ['Fry'] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.queryByRole('heading', { name: 'Prep Steps' })).toBeNull()
  })

  it('shows Servings, the source link and notes when present', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ servings: 4, sourceUrl: 'https://example.com/p', notes: 'Rest the batter' })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    expect(screen.getByText(/Servings: 4/)).toBeInTheDocument()
    const source = screen.getByRole('link', { name: 'Source, example.com, opens in a new tab' })
    expect(source).toHaveTextContent('example.com ↗')
    expect(source).toHaveClass('ui-button', 'ui-button--text', 'source-link')
    expect(source).toHaveAttribute('href', 'https://example.com/p')
    expect(source).toHaveAttribute('target', '_blank')
    expect(source).toHaveAttribute('rel', 'noopener')
    expect(screen.getByText('Rest the batter')).toBeInTheDocument()
  })

  it('shows a Source that is not a URL as written', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ sourceUrl: "Grandma's card" })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    const source = screen.getByRole('link', { name: "Source, Grandma's card, opens in a new tab" })
    expect(source).toHaveTextContent("Grandma's card ↗")
  })

  it('leaves out Servings, the source link and notes when absent', () => {
    render(<RecipeView recipeId={rid} recipe={recipe()} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.queryByText(/Servings/)).toBeNull()
    expect(screen.queryByRole('link', { name: /^Source/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Notes' })).toBeNull()
  })

  it('opens the editor from an Edit button in the top app bar', () => {
    render(<RecipeView recipeId={rid} recipe={recipe()} items={items} itemsPort={fakeItemsPort([])} editHref="#/recipes/r1/edit" cookHref="#/cook" onSetWanted={noop} />)
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Edit' }))
    expect(location.hash).toBe('#/recipes/r1/edit')
  })
})

describe('RecipeView cook button', () => {
  afterEach(() => localStorage.clear())
  const cooking = recipe({ ingredients: [{ name: 'Flour' }], steps: ['Whisk'] })

  it('reads Cook until ticks are saved for the Recipe, then Resume cooking', () => {
    const { unmount } = render(<RecipeView recipeId={rid} recipe={cooking} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.getByRole('button', { name: 'Cook' })).toBeInTheDocument()
    unmount()
    writeTicks(rid, cooking, { gather: [0], prep: [], cook: [] })
    render(<RecipeView recipeId={rid} recipe={cooking} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.getByRole('button', { name: 'Resume cooking' })).toBeInTheDocument()
  })

  it('reads Cook again once the Recipe has been edited', () => {
    writeTicks(rid, cooking, { gather: [0], prep: [], cook: [] })
    render(<RecipeView recipeId={rid} recipe={{ ...cooking, steps: ['Whisk well'] }} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.getByRole('button', { name: 'Cook' })).toBeInTheDocument()
  })
})

describe('RecipeView actually out', () => {
  afterEach(resetSnackbar)

  const watched = (state: core.State, itemId = 'flour', deleted = false): WatchedItem => ({
    id: id(itemId),
    name: itemId,
    state,
    deleted,
  })

  /** Renders the view over the port's live Items, so it re-renders when a State changes. */
  function Live({ port, ingredients }: { port: FakeItemsPort; ingredients: recipes.Ingredient[] }) {
    const [current, setCurrent] = useState<ItemsById>(new Map())
    useEffect(
      () =>
        port.watchItems(
          (list) =>
            setCurrent(
              new Map(list.map((item) => [item.id, { name: item.name, state: item.state, ...(item.deleted ? { deletedAt: { seconds: 1, nanoseconds: 0 } } : {}) }])),
            ),
          () => {},
        ),
      [port],
    )
    return <RecipeView recipeId={rid} recipe={recipe({ ingredients })} items={current} itemsPort={port} {...defaults} />
  }

  const renderWith = (port: FakeItemsPort, ...ingredients: recipes.Ingredient[]) =>
    render(
      <>
        <Live port={port} ingredients={ingredients} />
        <SnackbarHost />
      </>,
    )

  const flour: recipes.Ingredient = { name: 'Flour', itemId: id('flour') }
  const actuallyOut = (name = 'Flour') => within(line(name)).getByRole('button', { name: `Mark ${name} as out` })

  const noActuallyOut = (scope: Pick<typeof screen, 'queryByRole'> = screen) => scope.queryByRole('button', { name: /^Mark .* as out$/ })

  it('names the Ingredient in the button without surrounding whitespace', () => {
    renderWith(fakeItemsPort([watched('enough')]), { name: ' Flour ', itemId: id('flour') })
    expect(screen.getByRole('button', { name: 'Mark Flour as out' })).toBeInTheDocument()
  })

  it('shows the action as the text "Actually out"', () => {
    renderWith(fakeItemsPort([watched('enough')]), flour)
    expect(actuallyOut()).toHaveTextContent('Actually out')
  })

  it('offers "actually out" on a Linked Ingredient whose Item is not out, and sets it out', async () => {
    const port = fakeItemsPort([watched('enough')])
    renderWith(port, flour)
    await click(actuallyOut())
    expect(port.stateHistory(id('flour'))).toEqual(['out'])
  })

  it('flags the Ingredient Missing and drops the button once the Item is out', async () => {
    renderWith(fakeItemsPort([watched('enough')]), flour)
    await click(actuallyOut())
    expect(within(line('Flour')).getByText('Out')).toHaveClass('ingredient-flag--missing')
    expect(noActuallyOut(within(line('Flour')))).toBeNull()
  })

  it('offers it on a running low Item too', () => {
    renderWith(fakeItemsPort([watched('running low')]), flour)
    expect(actuallyOut()).toBeInTheDocument()
  })

  it('does not offer it when the Item is already out', () => {
    renderWith(fakeItemsPort([watched('out')]), flour)
    expect(noActuallyOut()).toBeNull()
  })

  it('does not offer it on an Unlinked Ingredient', () => {
    renderWith(fakeItemsPort([]), { name: 'Salt' })
    expect(noActuallyOut()).toBeNull()
  })

  it('does not offer it on an Assumed Ingredient', () => {
    renderWith(fakeItemsPort([]), { name: 'Water', assumed: true })
    expect(noActuallyOut()).toBeNull()
  })

  it('does not offer it when the Item is soft-deleted', () => {
    renderWith(fakeItemsPort([watched('enough', 'flour', true)]), flour)
    expect(noActuallyOut()).toBeNull()
  })

  it('does not offer it when the Item id is not among the Items', () => {
    renderWith(fakeItemsPort([watched('enough', 'other')]), flour)
    expect(noActuallyOut()).toBeNull()
  })

  const notOut = (name = 'Flour') => within(line(name)).getByRole('button', { name: `Mark ${name} as not out` })
  const noNotOut = (scope: Pick<typeof screen, 'queryByRole'> = screen) => scope.queryByRole('button', { name: /^Mark .* as not out$/ })

  it('offers "Not out" on a Linked Ingredient whose Item is out, and sets it enough', async () => {
    const port = fakeItemsPort([watched('out')])
    renderWith(port, flour)
    expect(notOut()).toHaveTextContent('Not out')
    await click(notOut())
    expect(port.stateHistory(id('flour'))).toEqual(['enough'])
    expect(noNotOut()).toBeNull()
    expect(actuallyOut()).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/^flour marked as not out$/)
  })

  it('names the Item, not the Ingredient, in the "marked as not out" message', async () => {
    renderWith(fakeItemsPort([watched('out', 'pasta')]), { name: 'Spaghetti', itemId: id('pasta') })
    await click(screen.getByRole('button', { name: 'Mark Spaghetti as not out' }))
    expect(screen.getByRole('status')).toHaveTextContent(/^pasta marked as not out$/)
  })

  it('restores Running low when "Not out" follows "Actually out" on a Running low Item', async () => {
    const port = fakeItemsPort([watched('running low')])
    renderWith(port, flour)
    await click(actuallyOut())
    await click(notOut())
    expect(port.stateHistory(id('flour'))).toEqual(['out', 'running low'])
  })

  it('falls back to enough when the Item was set elsewhere and marked out again after "Actually out" here', async () => {
    const port = fakeItemsPort([watched('running low')])
    renderWith(port, flour)
    await click(actuallyOut())
    await act(() => port.setItemState(id('flour'), 'enough'))
    await act(() => port.setItemState(id('flour'), 'out'))
    await click(notOut())
    expect(port.stateHistory(id('flour'))).toEqual(['out', 'enough', 'out', 'enough'])
  })

  it('offers "Not out" after the Item is marked out here', async () => {
    renderWith(fakeItemsPort([watched('enough')]), flour)
    await click(actuallyOut())
    expect(notOut()).toBeInTheDocument()
  })

  it('offers "Not out" only on a Linked Ingredient whose Item is out', () => {
    renderWith(fakeItemsPort([watched('enough'), watched('out', 'gone', true)]), flour, { name: 'Salt' }, { name: 'Water', assumed: true }, { name: 'Gone', itemId: id('gone') })
    expect(noNotOut()).toBeNull()
  })

  it('offers neither action on a Bought Ingredient', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ wanted: true, boughtIngredients: { Salt: true }, ingredients: [{ name: 'Salt' }] })}
        items={new Map()}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    expect(noNotOut()).toBeNull()
    expect(noActuallyOut()).toBeNull()
  })

  it('disables "Not out" and ignores a second click while the write is pending', async () => {
    const port = fakeItemsPort([watched('out')])
    const calls: core.State[] = []
    port.setItemState = (_id, state) => {
      calls.push(state)
      return new Promise(() => {})
    }
    renderWith(port, flour)
    await click(notOut())
    expect(notOut()).toBeDisabled()
    await click(notOut())
    expect(calls).toEqual(['enough'])
  })

  it('reports a refused "Not out" write', async () => {
    const port = fakeItemsPort([watched('out')])
    port.setItemState = () => Promise.reject(new Error('denied'))
    renderWith(port, flour)
    await click(notOut())
    expect(await screen.findByRole('alert')).toHaveTextContent('denied')
    expectAlertBanner(screen.getByRole('alert'), 'urgent')
    expect(screen.queryByText(/marked as not out/)).toBeNull()
  })

  it('keeps the "marked as out" Undo when a "Not out" write is refused', async () => {
    const port = fakeItemsPort([watched('enough')])
    renderWith(port, flour)
    await click(actuallyOut())
    port.setItemState = () => Promise.reject(new Error('denied'))
    await click(notOut())
    expect(await screen.findByRole('alert')).toHaveTextContent('denied')
    expect(screen.getByRole('status')).toHaveTextContent(/^flour marked as out(Undo)?$/)
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })

  it('names the Item, not the Ingredient, in the "marked as out" snackbar', async () => {
    const port = fakeItemsPort([watched('enough', 'pasta')])
    renderWith(port, { name: 'Spaghetti', itemId: id('pasta') })
    await click(screen.getByRole('button', { name: 'Mark Spaghetti as out' }))
    expect(screen.getByRole('status')).toHaveTextContent(/^pasta marked as out(Undo)?$/)
  })

  it('restores the previous State on Undo', async () => {
    const port = fakeItemsPort([watched('running low')])
    renderWith(port, flour)
    await click(actuallyOut())
    expect(screen.getByRole('status')).toHaveTextContent(/^flour marked as out(Undo)?$/)
    await click(screen.getByRole('button', { name: 'Undo' }))
    expect(port.stateHistory(id('flour'))).toEqual(['out', 'running low'])
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull()
  })

  it('offers Undo for the latest Item marked out, as the snackbar shows one message at a time', async () => {
    const port = fakeItemsPort([watched('enough'), watched('running low', 'milk')])
    renderWith(port, flour, { name: 'Milk', itemId: id('milk') })
    await click(actuallyOut('Flour'))
    await click(actuallyOut('Milk'))
    expect(screen.getByRole('status')).toHaveTextContent(/^milk marked as out(Undo)?$/)
    await click(screen.getByRole('button', { name: 'Undo' }))
    expect(port.stateHistory(id('milk'))).toEqual(['out', 'running low'])
    expect(port.stateHistory(id('flour'))).toEqual(['out'])
  })

  it('replaces the "marked as out" Undo with a "marked as not out" message naming the Item once it is not out', async () => {
    const port = fakeItemsPort([watched('enough', 'pasta')])
    renderWith(port, { name: 'Spaghetti', itemId: id('pasta') })
    await click(screen.getByRole('button', { name: 'Mark Spaghetti as out' }))
    expect(screen.getByRole('status')).toHaveTextContent(/^pasta marked as out(Undo)?$/)
    await click(screen.getByRole('button', { name: 'Mark Spaghetti as not out' }))
    expect(screen.getByRole('status')).toHaveTextContent(/^pasta marked as not out$/)
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull()
  })

  it('leaves a newer State alone when Undo is pressed after the Item is no longer out', async () => {
    const port = fakeItemsPort([watched('enough')])
    renderWith(port, flour)
    await click(actuallyOut())
    await act(async () => {
      await port.setItemState(id('flour'), 'enough')
    })
    await click(screen.getByRole('button', { name: 'Undo' }))
    expect(port.stateHistory(id('flour'))).toEqual(['out', 'enough'])
  })

  it('restores the previous State when Undo is pressed after the view is gone', async () => {
    const port = fakeItemsPort([watched('enough')])
    const view = render(<Live port={port} ingredients={[flour]} />)
    render(<SnackbarHost />)
    await click(actuallyOut())
    view.unmount()
    await click(screen.getByRole('button', { name: 'Undo' }))
    expect(port.stateHistory(id('flour'))).toEqual(['out', 'enough'])
  })

  it('leaves a newer State alone when Undo is pressed after the view is gone', async () => {
    const port = fakeItemsPort([watched('enough')])
    const view = render(<Live port={port} ingredients={[flour]} />)
    render(<SnackbarHost />)
    await click(actuallyOut())
    view.unmount()
    await act(async () => {
      await port.setItemState(id('flour'), 'running low')
    })
    await click(screen.getByRole('button', { name: 'Undo' }))
    expect(port.stateHistory(id('flour'))).toEqual(['out', 'running low'])
  })

  it('ignores a second click while the write is pending', async () => {
    const port = fakeItemsPort([watched('enough')])
    const calls: core.State[] = []
    port.setItemState = (_id, state) => {
      calls.push(state)
      return new Promise(() => {})
    }
    renderWith(port, flour)
    await click(actuallyOut())
    expect(actuallyOut()).toBeDisabled()
    await click(actuallyOut())
    expect(calls).toEqual(['out'])
  })

  it('reports a refused write', async () => {
    const port = fakeItemsPort([watched('enough')])
    port.setItemState = () => Promise.reject(new Error('denied'))
    renderWith(port, flour)
    await click(actuallyOut())
    expect(await screen.findByRole('alert')).toHaveTextContent('denied')
    expectAlertBanner(screen.getByRole('alert'), 'urgent')
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull()
  })
})

async function click(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element)
  })
}

describe('RecipeView top app bar', () => {
  it('titles the bar with the Recipe and offers a back arrow', () => {
    render(<RecipeView recipeId={rid} recipe={recipe()} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    const bar = within(screen.getByRole('banner'))
    expect(bar.getByRole('heading', { name: 'Pancakes' })).toBeInTheDocument()
    expect(bar.getByRole('button', { name: 'Back' })).toBeInTheDocument()
  })

  describe('the title in the body', () => {
    const title = 'A very long pancake recipe with buttermilk, blueberries and a drizzle of maple syrup'
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>
    const originals = {
      scrollHeight: Object.getOwnPropertyDescriptor(proto, 'scrollHeight'),
      clientHeight: Object.getOwnPropertyDescriptor(proto, 'clientHeight'),
    }
    afterEach(() => {
      for (const [key, original] of Object.entries(originals)) {
        if (original) Object.defineProperty(proto, key, original)
        else delete proto[key]
      }
    })
    function barTitleHeights(scrollHeight: number, clientHeight: number) {
      // Only the bar's title reports the stubbed heights; every other element keeps jsdom's 0.
      const stub = (value: number) => ({
        configurable: true,
        get(this: HTMLElement) {
          return this.classList.contains('shell-top-bar__title') ? value : 0
        },
      })
      Object.defineProperty(proto, 'scrollHeight', stub(scrollHeight))
      Object.defineProperty(proto, 'clientHeight', stub(clientHeight))
    }
    function renderTitled() {
      render(<RecipeView recipeId={rid} recipe={recipe({ title })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    }

    it('is left out when the bar shows the whole title', () => {
      barTitleHeights(40, 40)
      renderTitled()
      expect(screen.getAllByText(title)).toHaveLength(1)
      expect(screen.getByRole('banner')).toContainElement(screen.getByText(title))
    })

    it('shows whole, hidden from assistive technology, when the bar truncates it', async () => {
      barTitleHeights(120, 48)
      renderTitled()
      expect(screen.getAllByRole('heading', { name: title })).toHaveLength(1)
      const bodyCopy = await waitFor(() => {
        const copy = screen.getAllByText(title).find((candidate) => !screen.getByRole('banner').contains(candidate))
        expect(copy).toBeDefined()
        return copy
      })
      expect(bodyCopy?.closest('[aria-hidden="true"]')).not.toBeNull()
    })
  })
})

describe('RecipeView app bar scope', () => {
  it('renders the Recipe view as the bar\'s next sibling, which the title clamp depends on', () => {
    render(<RecipeView recipeId={rid} recipe={recipe()} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    expect(screen.getByRole('banner').nextElementSibling).toHaveClass('recipe-view')
  })
})

describe('RecipeView Add to Catalogue', () => {
  it('offers the Catalogue hand-off on an Unlinked Ingredient only', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ ingredients: [{ name: 'Flour', itemId: id('flour') }, { name: 'Salt' }, { name: 'Pepper', assumed: true }, { name: 'Eggs', itemId: id('eggs') }] })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    expect(screen.getAllByText('Add to Catalogue')).toHaveLength(1)
    const href = within(line('Salt')).getByText('Add to Catalogue').getAttribute('href')!
    expect(href).toBe(addToCatalogueHref(rid, 1, 'Salt'))
    expect(href).toMatch(/^\/home-catalogue\/#\/items\?add=Salt&return=/)
  })

  it('themes the hand-off as the same text-button link the editor uses', () => {
    render(<RecipeView recipeId={rid} recipe={recipe({ ingredients: [{ name: 'Salt' }] })} items={items} itemsPort={fakeItemsPort([])} {...defaults} />)
    const link = screen.getByRole('link', { name: 'Add Salt to Catalogue' })
    expect(link).toHaveClass('ui-button', 'ui-button--text', 'catalogue-hand-off-link')
  })
})

describe('RecipeView Catalogue hand-off row layout', () => {
  it('stacks the flag and hand-off under the text of an Unlinked Ingredient, and no other row', () => {
    render(
      <RecipeView
        recipeId={rid}
        recipe={recipe({ ingredients: [{ name: 'Flour', itemId: id('flour') }, { name: 'Salt' }, { name: 'Pepper', assumed: true }] })}
        items={items}
        itemsPort={fakeItemsPort([])}
        {...defaults}
      />,
    )
    expect(line('Salt').closest('li')).toHaveClass('ui-list-row--stack-trailing')
    expect(line('Flour').closest('li')).not.toHaveClass('ui-list-row--stack-trailing')
    expect(line('Pepper').closest('li')).not.toHaveClass('ui-list-row--stack-trailing')
  })
})

describe('RecipeView Want to make', () => {
  const view = (fields: Partial<recipes.Recipe>, onSetWanted: (wanted: boolean) => Promise<void>) =>
    render(<RecipeView recipeId={rid} recipe={recipe(fields)} items={items} itemsPort={fakeItemsPort([])} {...defaults} onSetWanted={onSetWanted} />)

  it('shows the switch off for a Recipe that is not Wanted, and on for one that is', () => {
    const { unmount } = view({}, noop)
    expect(screen.getByRole('switch', { name: 'Want to make' })).not.toBeChecked()
    unmount()
    view({ wanted: true }, noop)
    expect(screen.getByRole('switch', { name: 'Want to make' })).toBeChecked()
  })

  it('asks for the Recipe to be Wanted when switched on, and not Wanted when switched off', () => {
    const calls: boolean[] = []
    const onSetWanted = async (wanted: boolean) => void calls.push(wanted)
    const { unmount } = view({}, onSetWanted)
    fireEvent.click(screen.getByRole('switch', { name: 'Want to make' }))
    unmount()
    view({ wanted: true }, onSetWanted)
    fireEvent.click(screen.getByRole('switch', { name: 'Want to make' }))
    expect(calls).toEqual([true, false])
  })

  it('asks for the Recipe to be Wanted when the label text is tapped', () => {
    const calls: boolean[] = []
    view({}, async (wanted) => void calls.push(wanted))
    fireEvent.click(screen.getByText('Want to make'))
    expect(calls).toEqual([true])
  })

  it('disables the switch while a write is pending, so a quick second click sends nothing', async () => {
    const calls: boolean[] = []
    let settle = () => {}
    view({}, (wanted) => {
      calls.push(wanted)
      return new Promise<void>((resolve) => (settle = resolve))
    })
    const toggle = screen.getByRole('switch', { name: 'Want to make' })
    fireEvent.click(toggle)
    expect(toggle).toBeDisabled()
    fireEvent.click(toggle)
    expect(calls).toEqual([true])
    settle()
    await waitFor(() => expect(toggle).not.toBeDisabled())
  })

  it('says so when the write is refused', async () => {
    view({}, () => Promise.reject(new Error('permission-denied')))
    fireEvent.click(screen.getByRole('switch', { name: 'Want to make' }))
    expectAlertBanner(await screen.findByRole('alert'), 'urgent')
    expect(screen.getByRole('alert')).toHaveTextContent('permission-denied')
  })

  it('disables the switch offline with "Needs a connection", and works again once back online', () => {
    const calls: boolean[] = []
    const source = fakeConnectivity(false)
    render(
      <ConnectivityProvider source={source}>
        <RecipeView recipeId={rid} recipe={recipe({})} items={items} itemsPort={fakeItemsPort([])} {...defaults} onSetWanted={async (w) => void calls.push(w)} />
      </ConnectivityProvider>,
    )
    const toggle = screen.getByRole('switch', { name: 'Want to make' })
    expect(toggle).toBeDisabled()
    expect(toggle).toHaveAccessibleDescription('Needs a connection')
    act(() => source.set(true))
    expect(toggle).not.toBeDisabled()
    expect(toggle).not.toHaveAccessibleDescription()
    expect(screen.queryByText('Needs a connection')).toBeNull()
    fireEvent.click(toggle)
    expect(calls).toEqual([true])
  })
})
