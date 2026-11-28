import { useEffect, useRef } from 'preact/hooks'
import type { MutableRef } from 'preact/hooks'
import type { core } from 'data-platform'
import type { ItemsPort } from './items-port.ts'

/**
 * The names of the Items at home by id, kept in a ref so that reading them never re-renders; empty until they have arrived.
 * An Item the Catalogue has soft-deleted is left out, as in `useItemsById`. A failed watch leaves the names as they were.
 */
export function useItemNames(itemsPort: ItemsPort): MutableRef<ReadonlyMap<core.ItemId, string>> {
  const names = useRef<ReadonlyMap<core.ItemId, string>>(new Map())
  useEffect(
    () =>
      itemsPort.watchItems(
        (watched) => (names.current = new Map(watched.filter((i) => !i.deleted).map((i) => [i.id, i.name]))),
        () => {},
      ),
    [itemsPort],
  )
  return names
}
