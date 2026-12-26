import { getById } from "../../../core/db.js";

let queue = Promise.resolve();
const pending = new Map();
let timer = null;

export function save(api, writes, deletes = {}) {
  const storage = api.storage;
  const context = api.context;
  const result = queue
    .catch(() => {})
    .then(async () => {
      if (api.storage === storage && api.context === context)
        await api.save(writes, deletes);
      else await storage.save(writes, deletes);
    });
  queue = result;
  return result;
}

const keyFor = (api, id) => `${api.context.challenge.id}:${id}`;

export function updateCube(api, id, change, { debounce = false } = {}) {
  const key = keyFor(api, id);
  const base = currentEntry(api, id);
  if (!base) return Promise.resolve();
  const cube = change(structuredClone(base.cube || {}));
  pending.set(key, {
    api,
    storage: api.storage,
    context: api.context,
    id,
    cube,
  });
  if (debounce) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      flush().catch((error) =>
        api.context.ui.showToast(
          error.message || "Could not save cube changes.",
          "error",
        ),
      );
    }, 350);
    return Promise.resolve();
  }
  return flush();
}

export function currentEntry(api, id) {
  const entry = api.entry(id);
  const job = pending.get(keyFor(api, id));
  return entry && job ? { ...entry, cube: job.cube } : entry;
}

export async function flush() {
  clearTimeout(timer);
  timer = null;
  const jobs = [...pending.entries()];
  pending.clear();
  const writes = jobs.map(([key, job]) => {
    const result = queue
      .catch(() => {})
      .then(async () => {
        try {
          const latest = await getById("entries", job.id);
          if (!latest || latest.deletedAt) return;
          // Preserve completion and ordering changes made by the shared syllabus.
          const entry = {
            ...latest,
            cube: job.cube,
            updatedAt: new Date().toISOString(),
          };
          if (
            job.api.storage === job.storage &&
            job.api.context === job.context
          )
            await job.api.save({ entries: [entry] });
          else await job.storage.save({ entries: [entry] });
        } catch (error) {
          if (!pending.has(key)) pending.set(key, job);
          throw error;
        }
      });
    queue = result;
    return result;
  });
  await Promise.all(writes);
  await queue.catch(async (error) => {
    if (pending.size) throw error;
  });
}

export function hasPending() {
  return pending.size > 0;
}

export async function settle() {
  await queue.catch(() => {});
}
