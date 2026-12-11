// Boots the mock Arbox server once for the whole test run.
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

export const MOCK_PORT = 8790
export const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`

async function waitForServer(port: number, timeoutMs = 10000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/v2/whiteLabel/properties`, { method: 'POST' })
      if (res.ok) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`Mock server did not start on port ${port}`)
}

export async function setup() {
  const serverPath = path.resolve(here, '../../../mock-server/src/index.js')
  const child: ChildProcess = spawn(process.execPath, [serverPath], {
    env: { ...process.env, MOCK_PORT: String(MOCK_PORT), MOCK_LATENCY_MS: '0' },
    stdio: 'ignore',
  })
  child.on('error', (err) => console.error('[globalSetup] mock server spawn error:', err))

  try {
    await waitForServer(MOCK_PORT)
  } catch (e) {
    child.kill()
    throw e
  }

  return async () => {
    child.kill()
  }
}