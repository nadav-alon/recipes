import { createServer, type Server } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { chooseEmulatorPorts } from './ports.ts'

const held: Server[] = []
afterEach(() => Promise.all(held.splice(0).map((s) => new Promise((r) => s.close(r)))))

function hold(port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer()
    s.once('error', reject)
    s.listen(port, '127.0.0.1', () => {
      held.push(s)
      resolve((s.address() as { port: number }).port)
    })
  })
}

describe('chooseEmulatorPorts', () => {
  it('keeps ports given in the environment', async () => {
    const env = { DATA_PLATFORM_AUTH_PORT: '1111', DATA_PLATFORM_FIRESTORE_PORT: '2222', DATA_PLATFORM_HUB_PORT: '3333' }
    expect(await chooseEmulatorPorts(env)).toEqual(env)
  })

  it('takes other ports for those another session holds, all distinct', async () => {
    const taken = await Promise.all([hold(9099), hold(8090), hold(4400)].map((p) => p.catch(() => 0)))
    const chosen = await chooseEmulatorPorts({})
    const ports = Object.values(chosen).map(Number)
    expect(new Set(ports).size).toBe(3)
    for (const [i, usual] of [9099, 8090, 4400].entries()) {
      if (taken[i] !== 0) expect(ports).not.toContain(usual)
    }
  })

  it('keeps a lone given port off the others, all distinct', async () => {
    const chosen = await chooseEmulatorPorts({ DATA_PLATFORM_HUB_PORT: '9099' })
    expect(chosen.DATA_PLATFORM_HUB_PORT).toBe('9099')
    expect(new Set(Object.values(chosen)).size).toBe(3)
  })

  it('rejects given ports that repeat or are not port numbers', async () => {
    await expect(chooseEmulatorPorts({ DATA_PLATFORM_AUTH_PORT: '8090', DATA_PLATFORM_FIRESTORE_PORT: '8090' })).rejects.toThrow(/repeats/)
    await expect(chooseEmulatorPorts({ DATA_PLATFORM_AUTH_PORT: 'abc' })).rejects.toThrow(/not a port/)
  })
})
