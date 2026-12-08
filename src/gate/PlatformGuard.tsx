import { useEffect, useState } from 'preact/hooks'
import { doc, getDoc, type Firestore } from 'firebase/firestore'
import { AlertBanner } from 'household-ui/ui/AlertBanner.tsx'
import { core } from 'data-platform'

/** The platform's own setup guide, deployed and versioned with it. */
export const HOUSEHOLD_SETUP_DOC_URL =
  'https://github.com/nadav-alon/data-platform/blob/main/docs/household-setup.md'

/** The Household's deployed `meta/platform` doc, or `undefined` if none is deployed or it does not parse. */
async function readDeployedPlatform(db: Firestore): Promise<core.PlatformMeta | undefined> {
  const snapshot = await getDoc(doc(db, core.PLATFORM_DOC_PATH))
  const result = core.platformMetaSchema.safeParse(snapshot.data())
  return result.success ? result.data : undefined
}

/**
 * Compares the Household's deployed platform with the version this build is pinned to, and shows a
 * banner when it is outdated or missing, another when the app itself is behind the deploy's
 * `minRequiredPlatform` (no setup guide: only updating the app fixes it), and a third when the read
 * itself fails (offline, permission denied), since the version is then unknown. Renders nothing while the check is pending
 * or when it passes. The outdated banner can be dismissed; it stays hidden until the next mount.
 */
export function PlatformGuard({ db }: { db: Firestore }) {
  const [check, setCheck] = useState<core.PlatformCheck | 'failed' | null>(null)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setCheck(null)
    readDeployedPlatform(db)
      .then((deployed) => {
        if (!cancelled) setCheck(core.checkPlatform(deployed))
      })
      .catch(() => {
        if (!cancelled) setCheck('failed')
      })
    return () => {
      cancelled = true
    }
  }, [db])

  if (check === null || check === 'ok') return null
  if (check === 'failed') {
    return <AlertBanner message="Couldn't check your platform version. Check your connection and reload." />
  }
  if (dismissed) return null
  if (check === 'appOutdated') {
    return (
      <AlertBanner
        onDismiss={() => setDismissed(true)}
        message="This app is out of date for your Household's data setup. Update the app to keep using it safely."
      />
    )
  }
  return (
    <AlertBanner
      onDismiss={() => setDismissed(true)}
      message="This Household's data setup is out of date. Some things may not work until it is updated."
      action={{ label: 'Setup guide', onAction: () => window.open(HOUSEHOLD_SETUP_DOC_URL, '_blank', 'noopener,noreferrer') }}
    />
  )
}
