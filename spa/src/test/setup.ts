import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// jsdom has no ResizeObserver. Components that observe their own size
// (e.g. MenuBar's selector-collapse fit loop) would crash on mount without
// this. No-op stub: jsdom has no real layout, so there is nothing to
// observe — the components' initial measurement pass still runs.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
}

afterEach(() => {
  cleanup()
})