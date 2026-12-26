import { getSetting, setSetting } from './db.js';
import { scheduleAutomaticBackup } from './backup.js';

// Future modules can save one JSON document per challenge in the existing database.
// Core includes these documents in every backup and restore.
export function createModuleStorage(moduleId, challengeId, onSave = () => {}) {
  const key = `module:${moduleId}:${challengeId}`;
  return {
    async load() {
      return getSetting(key);
    },
    async save(value) {
      const serialized = JSON.stringify(value);
      if (serialized === undefined) throw new Error('Module data must be JSON-serialisable.');
      const saved = JSON.parse(serialized);
      await setSetting(key, saved);
      onSave(key, saved);
      scheduleAutomaticBackup();
    },
  };
}
