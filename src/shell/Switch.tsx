import './Switch.css'

export interface SwitchProps {
  /** The row's text; tapping it toggles the switch. */
  readonly label: string
  /** Whether the switch is on. */
  readonly checked: boolean
  /** Dims the row and ignores input, e.g. while a write is pending. */
  readonly disabled?: boolean
  /** Called when the user toggles; it receives no value, so the caller derives the next state from `checked`. */
  readonly onChange: () => void
}

/** A themed M3 switch in a row at least 48dp tall; the whole row, label included, toggles the native checkbox. */
export function Switch({ label, checked, disabled, onChange }: SwitchProps) {
  return (
    <label class="switch">
      <input class="switch__input" type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={onChange} />
      <span class="switch__track" aria-hidden="true">
        <span class="switch__handle" />
      </span>
      {label}
    </label>
  )
}
