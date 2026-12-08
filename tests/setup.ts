// Global test setup: in-memory IndexedDB for Dexie, and force mock AI providers
// so no unit test can ever call a paid API.
import "fake-indexeddb/auto";
process.env.PRIMER_FORCE_MOCKS = "1";
