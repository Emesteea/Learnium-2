import { createSyllabusCommunity } from '../../../core/syllabus/data/community.js';
import { invalid, isObject, list, pick } from '../../../core/community/content.js';
import { CUBE_TYPES, validateCubeEntry } from './model.js';

export const cubeCommunity = createSyllabusCommunity('rubiks-cube', {
  types: CUBE_TYPES,
  extend(entry) {
    if (entry.cube == null) {
      validateCubeEntry(entry);
      return {};
    }
    if (!isObject(entry.cube)) invalid();
    const cube = pick(entry.cube, {
      puzzle: 'string', setup: 'string', moves: 'string', alternatives: 'strings',
      method: 'string', stage: 'string', mode: 'string', hint: 'string',
      question: 'string', answer: 'string', options: 'strings',
      scrambleMode: 'string', inspection: 'boolean',
    });
    if (entry.cube.demonstrations != null) {
      cube.demonstrations = list(entry.cube.demonstrations, 'cube demonstrations').map((demo) => {
        if (!isObject(demo)) invalid();
        return { title: demo.title, setup: demo.setup, moves: demo.moves };
      });
    }
    if (entry.type === 'cube-algorithm') cube.familiarity = 'new';
    validateCubeEntry({ ...entry, cube });
    return { cube };
  },
});
