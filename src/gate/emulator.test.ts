import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { LOCAL_PROJECT_ID } from 'data-platform/local'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMULATOR_MODE, emulatorKit } from './emulator.ts'

afterEach(() => vi.unstubAllEnvs())

describe('emulatorKit', () => {
  it('points the app at the ports the served environment names', () => {
    vi.stubEnv('MODE', EMULATOR_MODE)
    vi.stubEnv('DATA_PLATFORM_AUTH_PORT', '9123')
    vi.stubEnv('DATA_PLATFORM_FIRESTORE_PORT', '8123')
    const app = initializeApp({ apiKey: 'local', projectId: LOCAL_PROJECT_ID }, 'emulator-ports')
    emulatorKit()!.connectLocal(app)
    expect(getAuth(app).emulatorConfig).toMatchObject({ host: '127.0.0.1', port: 9123 })
    expect(getFirestore(app).toJSON()).toMatchObject({ settings: { host: '127.0.0.1:8123' } })
  })
})
