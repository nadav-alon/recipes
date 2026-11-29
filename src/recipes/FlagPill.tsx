import type { core } from 'data-platform'

/** How a flag is coloured; each tone has a rule in screens.css. */
export type FlagTone = 'missing' | 'running-low' | 'assumed' | 'bought'

/** The words an Item's State is flagged with, shared by the Recipe view and the editor's Item picker. */
export const OUT_TEXT = 'Out'
export const RUNNING_LOW_TEXT = 'Running low'

/** The pill a flag is shown as. */
export function FlagPill({ text, tone }: { text: string; tone: FlagTone }) {
  return <span class={`pill ingredient-flag ingredient-flag--${tone}`}>{text}</span>
}

/** An Item's State as a pill: "Out" and "Running low" are shown, and an `enough` Item shows none. */
export function StatePill({ state }: { state: core.State }) {
  if (state === 'out') return <FlagPill text={OUT_TEXT} tone="missing" />
  if (state === 'running low') return <FlagPill text={RUNNING_LOW_TEXT} tone="running-low" />
  return null
}
