import { useState } from 'preact/hooks'
import type { recipes } from 'data-platform'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SegmentedButton } from 'household-ui/ui/SegmentedButton.tsx'
import { BackButton } from '../shell/BackButton.tsx'
import { FlagPill } from '../recipes/FlagPill.tsx'
import { classifyIngredient, ingredientLabel, isBought, type ItemsById } from '../recipes/makeability.ts'
import { flag, ingredientDetail } from '../recipes/RecipeView.tsx'

export type Stage = 'gather' | 'prep' | 'cook'

const STAGE_LABEL: Record<Stage, string> = { gather: 'Gather', prep: 'Prep', cook: 'Cook' }

export interface CookModeProps {
  recipe: recipes.Recipe
  items: ItemsById
  /** Where Back goes when there is no earlier screen of the app. */
  backHref: string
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

function GatherList({ recipe, items }: { recipe: recipes.Recipe; items: ItemsById }) {
  return (
    <ul>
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
          />
        )
      })}
    </ul>
  )
}

function StepsList({ steps }: { steps: readonly string[] }) {
  return (
    <ol class="step-list">
      {steps.map((step, index) => (
        <li key={index}>{step}</li>
      ))}
    </ol>
  )
}

/** Walks a Recipe through Gather, Prep and Cook under a stepper. */
export function CookMode({ recipe, items, backHref }: CookModeProps) {
  const stages = stagesOf(recipe)
  const [stage, setStage] = useState<Stage>(stages[0]!)
  const next = stages[stages.indexOf(stage) + 1]
  return (
    <TopAppBar title={recipe.title}>
      <main class="screen cook-mode">
        <BackButton fallback={backHref} />
        <SegmentedButton
          label="Stage"
          fill
          value={stage}
          onChange={setStage}
          options={stages.map((value) => ({ value, label: STAGE_LABEL[value] }))}
        />
        {stage === 'gather' && <GatherList recipe={recipe} items={items} />}
        {stage === 'prep' && <StepsList steps={recipe.prepSteps} />}
        {stage === 'cook' && <StepsList steps={recipe.steps} />}
        {next !== undefined && (
          <Button variant="filled" onClick={() => setStage(next)}>
            Next
          </Button>
        )}
      </main>
    </TopAppBar>
  )
}
