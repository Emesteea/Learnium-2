import { STORE_NAMES } from './db.js';
import { assertModuleCommonTools } from './syllabus/common-tools.js';

const modules = new Map();

export function registerModules(definitions) {
  const next = new Map();
  for (const module of definitions) {
    if (!module || typeof module.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(module.id) || !module.name || typeof module.open !== 'function') {
      throw new Error('A discipline module is missing a valid id, name, or open function.');
    }
    if (next.has(module.id)) throw new Error(`Duplicate discipline module: ${module.id}.`);
    assertModuleCommonTools(module);
    for (const store of module.data?.stores || []) {
      if (!STORE_NAMES.includes(store)) throw new Error(`Module ${module.id} declares an unknown data store: ${store}.`);
    }
    next.set(module.id, module);
  }
  modules.clear();
  for (const [id, module] of next) modules.set(id, module);
}

// Planned disciplines are display options only. A discipline becomes available
// when its functional module is registered with the same id.
const plannedDisciplines = [
  { id: 'general-learning', name: 'General' },
  { id: 'chess', name: 'Chess' },
  { id: 'web-development', name: 'Web Development' },
  { id: 'mathematics', name: 'Mathematics' },
  { id: 'rubiks-cube', name: "Rubik's Cube" },
  { id: 'music', name: 'Music' },
];

export function listDisciplines() {
  const disciplines = plannedDisciplines.map((discipline) => ({
    ...discipline,
    available: modules.has(discipline.id),
  }));
  for (const module of modules.values()) {
    if (!disciplines.some((discipline) => discipline.id === module.id)) {
      disciplines.push({ id: module.id, name: module.name, available: true });
    }
  }
  return disciplines;
}

export function unavailableDisciplineMessage(id) {
  const discipline = listDisciplines().find((item) => item.id === id);
  return discipline
    ? `${discipline.name} is currently under development and is not available yet. Please check back in a future update.`
    : 'Choose an available discipline.';
}

export function listModules() { return [...modules.values()]; }
export function getModule(id) { return modules.get(id); }

// Challenges saved by Chess Notebook have no module identifier.
export function getChallengeModuleId(challenge) {
  return challenge?.moduleId || 'chess';
}
