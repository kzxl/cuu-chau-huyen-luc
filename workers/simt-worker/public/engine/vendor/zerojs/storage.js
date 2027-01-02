// @ts-check
// Pure WinterCG / ES2022 storage adapters, coalesced document store, and versioned save envelopes.
// Zero ambient globals: web storage, KV bindings, and clocks are explicitly injected.

export {
  createMemoryBackend,
  createWebStorageBackend,
  createKvBackend,
  createIndexedDbBackend,
  createFallbackBackend,
  migrateBackend,
} from './storage--backends.js';
export { createDocumentStore } from './storage--document-store.js';
export { writeEnvelope, readEnvelope } from './storage--envelope.js';
