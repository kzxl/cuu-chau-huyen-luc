// Volatile save storage used when no KV namespace is bound. Bounded, because an isolate is shared by
// all visitors and has 128 MB in total: the least recently used clients are dropped first, and one
// client cannot take the whole budget. Sizes are in characters (up to 2 bytes each).

import { HttpError } from '@kzxl/zerojs/http';

export const MEMORY_LIMITS = Object.freeze({
  totalChars: 24_000_000,
  clientChars: 4_000_000
});

export function createMemorySaves({ totalChars, clientChars } = MEMORY_LIMITS) {
  const clients = new Map(); // Insertion order doubles as LRU order.
  let usedChars = 0;

  function touch(clientId) {
    const entry = clients.get(clientId);
    if (entry) {
      clients.delete(clientId);
      clients.set(clientId, entry);
    }
    return entry;
  }

  function drop(clientId) {
    usedChars -= clients.get(clientId)?.chars ?? 0;
    clients.delete(clientId);
  }

  return {
    get clientCount() { return clients.size; },
    get usedChars() { return usedChars; },
    clear() {
      clients.clear();
      usedChars = 0;
    },
    // Creating a backend allocates nothing in the store; a client is only recorded on its first write.
    backendFor(clientId) {
      return {
        mode: 'memory',
        async get(key) {
          return touch(clientId)?.items.get(key) ?? null;
        },
        async put(key, value) {
          const text = String(value);
          const entry = touch(clientId) ?? { items: new Map(), chars: 0 };
          const delta = text.length - (entry.items.get(key)?.length ?? 0);
          if (delta > 0 && entry.chars + delta > clientChars) {
            throw new HttpError('storage.quota', 'Đã hết dung lượng lưu tạm. Hãy xóa bớt bản lưu cũ.', 507);
          }
          clients.set(clientId, entry);
          entry.items.set(key, text);
          entry.chars += delta;
          usedChars += delta;
          for (const oldest of clients.keys()) {
            if (usedChars <= totalChars || oldest === clientId) break;
            drop(oldest);
          }
        },
        async delete(key) {
          const entry = clients.get(clientId);
          const text = entry?.items.get(key);
          if (text === undefined) return;
          entry.items.delete(key);
          entry.chars -= text.length;
          usedChars -= text.length;
          if (entry.items.size === 0) clients.delete(clientId);
        }
      };
    }
  };
}
