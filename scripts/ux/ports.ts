import { createServer } from 'node:net'

// `data-platform/local` exports none of these (data-platform v0.31.0 keeps them in its
// `emulator-config`); recheck them when bumping data-platform.
const EMULATOR_HOST = '127.0.0.1'
const AUTH_PORT_VARIABLE = 'DATA_PLATFORM_AUTH_PORT'
const FIRESTORE_PORT_VARIABLE = 'DATA_PLATFORM_FIRESTORE_PORT'
const HUB_PORT_VARIABLE = 'DATA_PLATFORM_HUB_PORT'
const AUTH_EMULATOR_PORT = 9099
const FIRESTORE_EMULATOR_PORT = 8090

/** The hub port firebase-tools uses when none is configured. */
const HUB_DEFAULT_PORT = 4400

/** Whether `port` can be bound on the emulators' host right now. */
function isFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer()
    probe.once('error', () => resolve(false))
    probe.listen(port, EMULATOR_HOST, () => probe.close(() => resolve(true)))
  })
}

/** A port the OS has just handed out as free, other than those in `taken`. */
async function anyFree(taken: ReadonlySet<number>): Promise<number> {
  for (;;) {
    const port = await new Promise<number>((resolve, reject) => {
      const probe = createServer()
      probe.once('error', reject)
      probe.listen(0, EMULATOR_HOST, () => {
        const { port } = probe.address() as { port: number }
        probe.close(() => resolve(port))
      })
    })
    if (!taken.has(port)) return port
  }
}

/**
 * The environment variables that give the local kit and the served app one set of Auth, Firestore
 * and hub ports. A variable already set in `env` is kept; each other port is its usual one when
 * that is free, else a free one, so a lone run uses the usual ports and a second run beside it
 * does not collide. No two of the ports are the same.
 */
export async function chooseEmulatorPorts(env: NodeJS.ProcessEnv): Promise<Record<string, string>> {
  const wanted = [
    [AUTH_PORT_VARIABLE, AUTH_EMULATOR_PORT],
    [FIRESTORE_PORT_VARIABLE, FIRESTORE_EMULATOR_PORT],
    [HUB_PORT_VARIABLE, HUB_DEFAULT_PORT],
  ] as const
  const chosen: Record<string, string> = {}
  const taken = new Set<number>()
  for (const [name, usual] of wanted) {
    const given = env[name]
    if (given !== undefined && given !== '') {
      chosen[name] = given
      taken.add(Number(given))
      continue
    }
    const port = !taken.has(usual) && (await isFree(usual)) ? usual : await anyFree(taken)
    chosen[name] = String(port)
    taken.add(port)
  }
  return chosen
}
