import { str } from '../../core/module-guide/fields.js';
import { specialisedGuides } from '../../core/module-guide/template.js';

// Keep this file free of CSS imports so the module guide tests can load it.
export const SPECIALISED_TYPES = [
  {
    id: 'interactive-practice',
    label: 'Interactive Practice',
    plural: 'Interactive Practices',
    icon: '▶',
    category: 'activity',
  },
];

// Describe every Specialised Tool. Update these whenever a tool or its data changes.
const tools = {
  'interactive-practice': {
    description: 'An interactive activity for practising this discipline.',
    // Explain the fields and allowed values to the AI assistant.
    rules: '"instructions" describes what to practise.',
    // The same fields this tool saves, without id, challengeId, parentId, or type.
    example: { title: 'First practice', instructions: 'Practise the main idea from the lesson, then explain what you noticed.' },
    // Validate an imported entry and return the fields to save.
    normalize: (entry) => ({ instructions: str(entry, 'instructions') }),
  },
};

export const guide = {
  icon: '▶',
  summary: 'A short description shown on the module tile.',
  introduction: 'Introduce this module and what learners can do with it.',
  purpose: 'Explain who this module is for and what it helps them achieve.',
  steps: [
    'Create a challenge and choose Example Discipline as its discipline.',
    'Use Add to create an Item for each topic.',
    'Add an Interactive Practice inside an Item.',
    'On a phone or tablet, Study is for opening and practising existing content. Back returns one step, and Menu opens the other pages. Switch to Prepare to create, import, or edit the syllabus.',
  ],
  tips: [],
  exampleTitle: 'My Example Discipline challenge',
  exampleCategory: 'Example Discipline',
  // Optional: kinds of reliable sources for AI research. `presets` and `preferenceText` can extend src/core/module-guide/preferences.js.
  sources: 'official bodies and established references for this discipline',
  promptNotes: [
    'Write complete lessons with an explanation, a short example, and what the learner should notice.',
    'Place each specialised tool in the same Item as the lesson it practises.',
  ],
  // A typical teaching cycle for this discipline, added to the Book Philosophy instructions.
  studyFlow: 'a lesson with an example, an Interactive Practice on the same idea, a short quiz, then a review.',
  // Optional: `exampleFlow` sets the order of the example entries. See docs/handbook/11-module-development.md.
  tools: specialisedGuides(SPECIALISED_TYPES, tools),
};
