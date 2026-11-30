/** Resolves once the history has stopped traversing: no popstate for a whole tick, so every Back issued so far has landed. */
export async function historyQuiet(): Promise<void> {
  let traversed = true
  const onPop = () => (traversed = true)
  addEventListener('popstate', onPop)
  while (traversed) {
    traversed = false
    await new Promise((resolve) => setTimeout(resolve, 15))
  }
  removeEventListener('popstate', onPop)
}
