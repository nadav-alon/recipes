import { useEffect, useRef, useState } from 'preact/hooks'
import type { recipes } from 'data-platform'
import { TopAppBar, TopAppBarActions } from 'household-ui/shell/TopAppBar.tsx'
import { AlertBanner } from 'household-ui/ui/AlertBanner.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Checkbox } from 'household-ui/ui/Checkbox.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SegmentedButton } from 'household-ui/ui/SegmentedButton.tsx'
import { returnTo } from '../routes.ts'
import { BackButton } from '../shell/BackButton.tsx'
import { FlagPill } from '../recipes/FlagPill.tsx'
import { classifyIngredient, ingredientLabel, isBought, isWanted, type ItemsById } from '../recipes/makeability.ts'
import type { RecipeId } from '../recipes/recipe-store.ts'
import { flag, ingredientDetail } from '../recipes/ingredient-text.ts'
import { useWakeLock } from './use-wake-lock.ts'
import { NO_TICKS, readTicks, resumeStage, writeTicks, type Stage, type Ticks } from './cook-ticks.ts'

const STAGE_LABEL: Record<Stage, string> = { gather: 'Gather', prep: 'Prep', cook: 'Cook' }

export interface CookModeProps {
  /** The Recipe's id, which its ticks are kept under. */
  recipeId: RecipeId
  recipe: recipes.Recipe
  items: ItemsById
  /** The Recipe's view: where Back goes when there is no earlier screen of the app, and where Done returns to. */
  backHref: string
  /** Writes the Recipe Wanted or not Wanted, as the Recipe view does; resolves once the server has it. */
  onSetWanted: (wanted: boolean) => Promise<void>
}

/**
 * The stages a Recipe is cooked in, in order. A stage with nothing in it is left out; Cook is always there,
 * so the way to finish is too.
 */
export function stagesOf(recipe: recipes.Recipe): readonly Stage[] {
  const stages: Stage[] = []
  if (recipe.ingredients.length > 0) stages.push('gather')
  if (recipe.prepSteps.length > 0) stages.push('prep')
  stages.push('cook')
  return stages
}

function GatherList({ recipe, items, ticked, onToggle }: { recipe: recipes.Recipe; items: ItemsById; ticked: readonly number[]; onToggle: (index: number) => void }) {
  const current = recipe.ingredients.findIndex((_, index) => !ticked.includes(index))
  const listRef = useRef<HTMLUListElement | null>(null)
  const scrolledTo = useRef<number | undefined>(undefined)
  // ListRow takes no class or ref, so the current row is marked on its <li> after each render.
  useEffect(() => {
    const rows = listRef.current?.querySelectorAll(':scope > li') ?? []
    rows.forEach((row, index) => {
      row.classList.toggle('cook-step--current', index === current)
      if (index === current) row.setAttribute('aria-current', 'step')
      else row.removeAttribute('aria-current')
    })
    if (scrolledTo.current !== current) {
      scrolledTo.current = current
      rows[current]?.scrollIntoView?.({ block: 'center' })
    }
  })
  return (
    <ul ref={listRef}>
      {recipe.ingredients.map((ingredient, index) => {
        const status = classifyIngredient(ingredient, items, isBought(recipe, ingredient.name))
        const flagged = flag(status)
        return (
          <ListRow
            key={index}
            headline={ingredientLabel(ingredient, items)}
            supporting={ingredientDetail(ingredient) || undefined}
            muted={status.kind === 'missing'}
            trailing={flagged === null ? undefined : <FlagPill text={flagged.text} tone={flagged.tone} />}
            control={<Checkbox checked={ticked.includes(index)} onChange={() => onToggle(index)} />}
          />
        )
      })}
    </ul>
  )
}

/** A checklist of a stage's steps; the first unticked one is highlighted and scrolled to. */
function StepsList({ steps, ticked, onToggle }: { steps: readonly string[]; ticked: readonly number[]; onToggle: (index: number) => void }) {
  const current = steps.findIndex((_, index) => !ticked.includes(index))
  const currentRef = useRef<HTMLLIElement | null>(null)
  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: 'center' })
  }, [current])
  return (
    <ul class="cook-steps">
      {steps.map((step, index) => (
        <li
          key={index}
          class={index === current ? 'cook-step cook-step--current' : 'cook-step'}
          aria-current={index === current ? 'step' : undefined}
          ref={index === current ? currentRef : undefined}
        >
          <Checkbox label={step} checked={ticked.includes(index)} onChange={() => onToggle(index)} />
        </li>
      ))}
    </ul>
  )
}

/** Walks a Recipe through Gather, Prep and Cook under a stepper. */
export function CookMode({ recipeId, recipe, items, backHref, onSetWanted }: CookModeProps) {
  const stages = stagesOf(recipe)
  const mayDim = useWakeLock()
  const [ticks, setTicks] = useState<Ticks>(() => readTicks(recipeId, recipe))
  const [stage, setStage] = useState<Stage>(() => resumeStage(recipe, stages, ticks))
  const toggle = (which: Stage, index: number) => {
    const ticked = ticks[which].includes(index) ? ticks[which].filter((i) => i !== index) : [...ticks[which], index]
    const next = { ...ticks, [which]: ticked }
    setTicks(next)
    writeTicks(recipeId, recipe, next)
  }
  const clear = () => {
    setTicks(NO_TICKS)
    writeTicks(recipeId, recipe, NO_TICKS)
  }
  const [failure, setFailure] = useState<string | null>(null)
  const finish = () => {
    clear()
    returnTo(backHref)
  }
  const next = stages[stages.indexOf(stage) + 1]
  return (
    <TopAppBar title={recipe.title}>
      <main class="screen cook-mode">
        <BackButton fallback={backHref} />
        <TopAppBarActions>
          <Button
            variant="text"
            onClick={() => {
              clear()
              setStage(stages[0]!)
            }}
          >
            Start over
          </Button>
        </TopAppBarActions>
        {failure !== null && <AlertBanner message={failure} />}
        {mayDim && <p class="cook-wake-note">Your screen may sleep while you cook.</p>}
        <SegmentedButton
          label="Stage"
          fill
          value={stage}
          onChange={setStage}
          options={stages.map((value) => ({ value, label: STAGE_LABEL[value] }))}
        />
        {stage === 'gather' && <GatherList recipe={recipe} items={items} ticked={ticks.gather} onToggle={(i) => toggle('gather', i)} />}
        {stage === 'prep' && <StepsList steps={recipe.prepSteps} ticked={ticks.prep} onToggle={(i) => toggle('prep', i)} />}
        {stage === 'cook' && <StepsList steps={recipe.steps} ticked={ticks.cook} onToggle={(i) => toggle('cook', i)} />}
        {stage === 'cook' && (
          <Button
            variant="filled"
            onClick={() => {
              // Making the Recipe un-Wants it. Offline the write is refused: say so and stay, ticks kept, so Done can be tried again.
              if (!isWanted(recipe)) return finish()
              setFailure(null)
              onSetWanted(false).then(finish, (error: unknown) => setFailure(error instanceof Error ? error.message : String(error)))
            }}
          >
            Done
          </Button>
        )}
        {next !== undefined && (
          <Button variant="filled" onClick={() => setStage(next)}>
            Next
          </Button>
        )}
      </main>
    </TopAppBar>
  )
}
