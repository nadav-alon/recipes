import type { ComponentChildren } from 'preact'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { ProgressIndicator } from 'household-ui/ui/ProgressIndicator.tsx'

/** A screen waiting for its data: the app bar with the screen's `title` (and any `children`, such as Back), and the progress indicator. `showLabel` also prints the label as visible text. */
export function LoadingScreen({
  title,
  label,
  showLabel = false,
  children,
}: {
  title: string
  label: string
  showLabel?: boolean
  children?: ComponentChildren
}) {
  return (
    <TopAppBar title={title}>
      {children}
      <main class="screen screen--loading">
        <ProgressIndicator variant="circular" label={label} />
        {showLabel && <p>{label}</p>}
      </main>
    </TopAppBar>
  )
}
