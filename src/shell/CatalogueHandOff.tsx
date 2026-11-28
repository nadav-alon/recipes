import type { ComponentChildren, JSX } from 'preact'

/** The one Catalogue hand-off: a real link to the Catalogue's add-Item page, themed as a household-ui text button. */
export function CatalogueHandOff({
  href,
  children,
  ...rest
}: { href: string; children: ComponentChildren } & Pick<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, 'aria-label' | 'aria-describedby'>) {
  return (
    <a {...rest} href={href} class="ui-button ui-button--text catalogue-hand-off-link">
      {children}
    </a>
  )
}
