import { useState } from 'preact/hooks'
import type { ItemsPort } from '../items/items-port.ts'
import { useItemsById } from '../items/use-items-by-id.ts'
import type { RecipeStore } from '../recipes/recipe-store.ts'
import { useRecipeEntries } from '../recipes/use-recipe-entries.ts'
import { ingredientLabel, isWanted, type ItemsById } from '../recipes/makeability.ts'
import { navigate, NEW_RECIPE_HREF, recipeHref } from '../routes.ts'
import { TopAppBar, TopAppBarActions } from 'household-ui/shell/TopAppBar.tsx'
import { AlertBanner } from 'household-ui/ui/AlertBanner.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Fab } from 'household-ui/ui/Fab.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import ChevronRight from '~icons/material-symbols/chevron-right'
import Add from '~icons/material-symbols/add'
import { LoadingScreen } from '../shell/LoadingScreen.tsx'
import { AccountAction } from '../gate/account.tsx'
import { useWideViewport } from './use-wide-viewport.ts'
import { homeSections, isEmpty, isSearching, type ClassifiedEntry } from './home-sections.ts'

export interface HomeScreenProps {
  recipeStore: RecipeStore
  itemsPort: ItemsPort
}

/**
 * The home screen: Makeable Recipes, then Almost makeable ones with what each is Missing, then
 * every other Recipe. Nothing is shown until both the Recipes and the Items have arrived, so a
 * Recipe is never judged against an Item list that has not loaded yet.
 */
export function HomeScreen({ recipeStore, itemsPort }: HomeScreenProps) {
  const { entries, failed, fail, retry, attempt } = useRecipeEntries(recipeStore)
  const wide = useWideViewport()
  const [query, setQuery] = useState('')
  const items = useItemsById(itemsPort, fail, attempt)

  if (failed)
    return (
      <TopAppBar title="Recipes">
        <main class="screen">
          <AlertBanner message="The Recipes could not be loaded." action={{ label: 'Retry', onAction: retry }} />
        </main>
      </TopAppBar>
    )
  if (entries === null || items === null)
    return <LoadingScreen title="Recipes" label="Loading Recipes" />
  const sections = homeSections(entries, items, query)
  const searching = isSearching(query)
  const noMatch = searching && isEmpty(sections)
  const newRecipe = () => navigate(NEW_RECIPE_HREF)

  return (
    <TopAppBar title="Recipes">
      <main class="screen">
        <AccountAction />
        {wide ? (
          <TopAppBarActions>
            <Button variant="tonal" onClick={newRecipe}>
              New Recipe
            </Button>
          </TopAppBarActions>
        ) : (
          <Fab symbol={Add} label="New Recipe" onClick={newRecipe} />
        )}
        <TextField
          label="Search Recipes"
          type="search"
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
        />
        {noMatch ? (
          <p role="status">No Recipe matches “{query.trim()}”.</p>
        ) : (
          <>
            <Section
              title="Makeable"
              list={sections.makeable}
              empty={searching ? null : 'Nothing is makeable from what is at home right now.'}
            />
            <Section
              title="Almost makeable"
              list={sections.almostMakeable}
              empty={searching ? null : 'No Recipe is only one or two Ingredients short.'}
              missingItems={items}
            />
            <Section
              title="Other Recipes"
              list={sections.other}
              empty={searching ? null : 'No other Recipes.'}
              missingItems={items}
            />
          </>
        )}
      </main>
    </TopAppBar>
  )
}

interface SectionProps {
  title: string
  list: ClassifiedEntry[]
  /** What the section says when `list` is empty; `null` leaves an empty section out entirely. */
  empty: string | null
  /** Present on the sections that list what is Missing; the Items name what each Missing Ingredient is linked to. */
  missingItems?: ItemsById
}

function Section({ title, list, empty, missingItems }: SectionProps) {
  if (empty === null && list.length === 0) return null
  const headingId = `home-${title.replace(/ /g, '-')}`
  return (
    <section aria-labelledby={headingId}>
      <SectionHeading level={2} id={headingId}>
        {title}
      </SectionHeading>
      {list.length === 0 && <p>{empty}</p>}
      <ul>
        {list.map(({ entry, classification }) => {
          const href = recipeHref(entry.id)
          return (
            <ListRow
              key={entry.id}
              headline={entry.recipe.title}
              supporting={missingItems ? missingLabel(classification, missingItems) : undefined}
              trailing={
                <span class="trailing-cluster">
                  {isWanted(entry.recipe) && <span class="pill wanted-tag">Want to make</span>}
                  <ChevronRight aria-hidden="true" data-testid="recipe-row-chevron" />
                </span>
              }
              href={href}
              onFollow={() => navigate(href)}
            />
          )
        })}
      </ul>
    </section>
  )
}

function missingLabel(classification: ClassifiedEntry['classification'], items: ItemsById): string {
  return `Missing ${classification.missing}: ${missingNames(classification, items)}`
}

function missingNames({ missingIngredients }: ClassifiedEntry['classification'], items: ItemsById): string {
  return missingIngredients
    .map(({ ingredient, reason }) => {
      if (reason === 'item soft-deleted') return `${ingredient.name} (Item deleted)`
      return ingredientLabel(ingredient, items)
    })
    .join(', ')
}
