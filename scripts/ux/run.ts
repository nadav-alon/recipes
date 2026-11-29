import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { LOCAL_PROJECT_ID, seedFixtures, type ScenarioName } from 'data-platform/local'
import { EMULATOR_MODE } from '../../src/gate/emulator.ts'
import { parseScenario } from './args.ts'
import { chooseEmulatorPorts, EMULATOR_HOST } from './ports.ts'
import { uxFixtures } from './fixtures.ts'

// The two constants below restate data-platform v0.31.0's internals, which `data-platform/local`
// does not export (the ready line it logs, the layout of its `dist/`). Recheck them when
// bumping data-platform; exporting them from the kit is the durable fix.
/** What the local kit prints once the scenario is seeded and its Auth users exist (data-platform v0.31.0). */
const SEEDED = /Seeded scenario/

/** The kit's launcher, `dist/local/bin.js` in data-platform v0.31.0. */
const KIT_BIN = createRequire(import.meta.url).resolve('data-platform/local').replace(/index\.js$/, 'bin.js')

/** Writes the ux fixtures into the local Firestore emulator, bypassing the rules as the kit does. */
async function writeFixtures(scenario: ScenarioName, firestorePort: string): Promise<void> {
  process.env.FIRESTORE_EMULATOR_HOST = `${EMULATOR_HOST}:${firestorePort}`
  const app = initializeApp({ projectId: LOCAL_PROJECT_ID }, 'ux-fixtures')
  try {
    const db = getFirestore(app)
    await seedFixtures({ set: async (path, data) => void (await db.doc(path).set(data)) }, uxFixtures(scenario))
  } finally {
    await deleteApp(app)
  }
}

/**
 * Starts the data-platform local kit (Auth and Firestore emulators, the scenario seeded), adds the
 * Recipes app's own fixtures, then serves the app in `emulator` mode and prints its URL. Runs until interrupted.
 */
async function main(): Promise<void> {
  const scenario = parseScenario(process.argv.slice(2))
  // This run's own ports, so it can run beside another app's session; the kit reads them from its
  // environment, and Vite hands the served app the same variables (see `emulatorKit`).
  const ports = await chooseEmulatorPorts(process.env)
  Object.assign(process.env, ports)
  const kit = spawn(process.execPath, [KIT_BIN, scenario], { env: process.env, stdio: ['inherit', 'pipe', 'inherit'] })
  const kitExited = new Promise<number>((resolve) => kit.once('exit', (code) => resolve(code ?? 1)))
  const seeded = new Promise<void>((resolve) => {
    kit.stdout.on('data', (chunk: Buffer) => {
      process.stdout.write(chunk)
      if (SEEDED.test(chunk.toString())) resolve()
    })
  })
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => kit.kill(signal))
  // Whatever else ends this process (a crash after the spawn, `process.exit`), the emulators go with it.
  process.on('exit', () => {
    kit.kill()
  })

  const ready = await Promise.race([seeded.then(() => true), kitExited.then(() => false)])
  if (!ready) throw new Error('The local emulators exited before the scenario was seeded')
  await writeFixtures(scenario, ports.DATA_PLATFORM_FIRESTORE_PORT)

  // `--strict-port` makes a taken port an error rather than a move, for callers that wait on a fixed address.
  const strictPort = process.argv.includes('--strict-port')
  const server = await createServer({ mode: EMULATOR_MODE, envPrefix: ['VITE_', 'DATA_PLATFORM_'], server: { strictPort } })
  await server.listen()
  const [url] = server.resolvedUrls?.local ?? []
  console.log(`\nRecipes is served at ${url ?? 'the address Vite printed above'} (scenario "${scenario}").`)

  process.exitCode = await kitExited
  await server.close()
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
