import { MemoryEventStore } from 'soroban-events'; // reference implementation
// Minimal EventStore: put/get/has/delete/count/clear/list
export class MapEventStore {
  #events = new Map();
  async put(event) { this.#events.set(String(event.id), event); return event; }
  async get(id) { return this.#events.get(String(id)) ?? null; }
  async has(id) { return this.#events.has(String(id)); }
  async delete(id) { return this.#events.delete(String(id)); }
  async count() { return this.#events.size; }
  async clear() { this.#events.clear(); }
  async list({ startLedger = 0, endLedger = Number.MAX_SAFE_INTEGER, limit = 1000, offset = 0 } = {}) {
    return [...this.#events.values()]
      .filter(e => e.ledger >= startLedger && e.ledger <= endLedger)
      .sort((a, b) => a.ledger - b.ledger).slice(offset, offset + limit);
  }
}
