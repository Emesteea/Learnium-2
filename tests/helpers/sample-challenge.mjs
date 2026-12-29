// Sample challenge used to seed browser tests. Its layout, with one nested Item per tool
// group, stays fixed so that those tests do not depend on the AI template example.
import { EXPORT_FORMAT, EXPORT_VERSION, guideGroups, SHARED_TOOLS } from '../../src/core/module-guide/template.js';

export function exampleChallenge(module) {
  const challengeId = 'challenge-1';
  const entries = [];
  const add = (type, fields, parentId) => {
    const id = `entry-${entries.length + 1}`;
    entries.push({ id, challengeId, parentId, type, ...structuredClone(fields) });
    return id;
  };
  const unit = add('item', SHARED_TOOLS.item.example, null);
  const core = add('item', { title: 'Core ideas', description: 'A nested topic inside Unit 1. Lessons and notes for the first ideas go here.' }, unit);
  const groups = guideGroups(module);
  const hasSpecialised = groups.some((group) => group.id === 'specialised' && group.tools.length);
  const guided = hasSpecialised
    ? add('item', { title: 'Guided practice', description: 'A nested topic for the specialised tools that belong with this unit.' }, unit)
    : null;
  const practice = add('item', { title: 'Check your understanding', description: 'A nested topic for quizzes, flashcards, and exercises after the lessons.' }, unit);
  for (const group of groups) {
    for (const tool of group.tools) {
      if (tool.id === 'item') continue;
      const example = module.guide?.examples?.[tool.id] || tool.example;
      const parent = group.id === 'practice' ? practice : group.id === 'specialised' ? guided : core;
      add(tool.id, example, parent);
      for (const extra of tool.moreExamples || []) add(tool.id, extra, parent);
    }
  }
  const nextUnit = add('item', { title: 'Unit 2: Next topic', description: 'A second top-level Item. Use one Item for each later unit.' }, null);
  add('lesson', {
    title: 'What this unit covers',
    content: '<h2>Next topic</h2><p>Introduce the next unit in a short lesson. Keep later lessons, practice, and specialised tools inside this Item or inside nested Items.</p>',
  }, nextUnit);
  add('note', {
    title: 'Next steps',
    content: '<h2>What to do next</h2><ul><li>Review the flashcards in two days.</li><li>Add any diagram or lesson image by editing the lesson.</li><li>Upload a reference PDF with Add &gt; Reference.</li></ul>',
  }, null);
  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_VERSION,
    data: {
      challenges: [{
        id: challengeId,
        moduleId: module.id,
        title: module.guide?.exampleTitle || `My ${module.name} challenge`,
        description: 'A short summary of this challenge.',
        objective: 'What I want to be able to do by the end.',
        category: module.guide?.exampleCategory || module.name,
        difficulty: 'beginner',
      }],
      entries,
    },
  };
}
