import { COMMON_TYPES, PRACTICE_TYPES } from '../syllabus/utils/index.js';
import { bool, choice, each, fail, list, richText, str, strings } from './fields.js';

export const EXPORT_FORMAT = 'chess-notebook-backup';
export const EXPORT_VERSION = 1;

const RICH_RULES = 'Use simple HTML in "content": <p>, <br>, <h2>, <h3>, <strong>, <em>, <u>, <ul>, <ol>, <li>, <blockquote>, and <a href="https://...">. Do not include images.';

function reading(entry) {
  return { content: richText(str(entry, 'content', { required: true })) };
}

function question(item) {
  const kind = choice(item, 'kind', ['mcq', 'truefalse', 'typed'], 'mcq');
  const prompt = str(item, 'prompt', { required: true });
  let answer = str(item, 'answer', { required: true });
  let options = [];
  if (kind === 'mcq') {
    options = strings(item, 'options');
    if (options.length < 2 || options.length > 4) fail('"options" must contain 2 to 4 choices.');
    if (!options.includes(answer)) fail(`"answer" must exactly match one of the options. Got "${answer}".`);
  }
  if (kind === 'truefalse') {
    answer = answer.toLowerCase();
    if (!['true', 'false'].includes(answer)) fail('"answer" must be "true" or "false".');
  }
  return {
    kind, prompt, options, answer,
    accepted: strings(item, 'accepted'),
    caseSensitive: bool(item, 'caseSensitive'),
    explanation: str(item, 'explanation'),
  };
}

// Every shared tool except Reference, which needs an uploaded file.
export const SHARED_TOOLS = {
  item: {
    description: 'Groups other content into a section. Items can contain other Items.',
    rules: '"description" is optional. Put content inside an Item by setting its "parentId" to the Item\'s "id".',
    example: { title: 'Unit 1: Foundations', description: 'The basic ideas for this challenge.' },
    normalize: (entry) => ({ description: str(entry, 'description') }),
  },
  note: {
    description: 'A short formatted note for reminders and quick reference.',
    rules: RICH_RULES,
    example: { title: 'Key reminder', content: '<p>Review this unit once more tomorrow.</p>' },
    normalize: reading,
  },
  lesson: {
    description: 'Formatted learning material to read and study.',
    rules: RICH_RULES,
    example: {
      title: 'Introduction',
      content: '<h2>What you will learn</h2><p>Explain the main idea here.</p><ul><li>First point</li><li>Second point</li></ul>',
    },
    normalize: reading,
  },
  quiz: {
    description: 'Multiple-choice, true/false, and typed-answer questions with feedback.',
    rules: '"kind" is "mcq", "truefalse", or "typed". An mcq has 2 to 4 "options" and its "answer" exactly matches one of them. A truefalse "answer" is "true" or "false". "accepted" lists other accepted typed answers.',
    example: {
      title: 'Check your understanding',
      instructions: 'Answer each question.',
      questions: [
        { kind: 'mcq', prompt: 'Which option is correct?', options: ['Option A', 'Option B', 'Option C'], answer: 'Option A', explanation: 'Why Option A is correct.' },
        { kind: 'truefalse', prompt: 'This statement is true.', answer: 'true', explanation: 'Why it is true.' },
        { kind: 'typed', prompt: 'Name the key term.', answer: 'term', accepted: ['the term'], caseSensitive: false, explanation: 'Why this is the answer.' },
      ],
    },
    normalize: (entry) => ({
      instructions: str(entry, 'instructions'),
      questions: each(list(entry, 'questions', { required: true }), 'questions', question),
    }),
  },
  flashcards: {
    description: 'A deck of cards for recall practice.',
    rules: 'Each card needs a "prompt" and an "answer". "explanation" is optional.',
    example: {
      title: 'Key terms',
      cards: [{ prompt: 'Term', answer: 'Meaning', explanation: 'An optional extra detail.' }],
    },
    normalize: (entry) => ({
      cards: each(list(entry, 'cards', { required: true }), 'cards', (card) => ({
        prompt: str(card, 'prompt', { required: true }),
        answer: str(card, 'answer', { required: true }),
        explanation: str(card, 'explanation'),
      })),
    }),
  },
  exercise: {
    description: 'An open-ended task that the learner reviews against a reference answer and criteria.',
    rules: '"instructions" is required. "criteria" is a list of points for checking the learner\'s own work.',
    example: {
      title: 'Apply what you learned',
      instructions: 'Describe the task to complete.',
      referenceAnswer: 'An example of a good answer.',
      criteria: ['Covers the main idea', 'Gives an example'],
      responseEnabled: true,
    },
    normalize: (entry) => ({
      instructions: str(entry, 'instructions', { required: true }),
      referenceAnswer: str(entry, 'referenceAnswer'),
      criteria: strings(entry, 'criteria'),
      responseEnabled: bool(entry, 'responseEnabled', true),
    }),
  },
};

export const UNSUPPORTED_SHARED_TOOLS = ['material'];

function shared(types) {
  return types.filter((type) => SHARED_TOOLS[type.id]).map((type) => ({ ...type, ...SHARED_TOOLS[type.id] }));
}

// Pair a module's Specialised Tools with their guide content.
export function specialisedGuides(types, guides) {
  return types.filter((type) => guides[type.id]).map((type) => ({ ...type, ...guides[type.id] }));
}

export function guideGroups(module) {
  const guide = module.guide || {};
  return [
    { id: 'common', label: 'Common Tools', tools: shared(COMMON_TYPES) },
    { id: 'specialised', label: 'Specialised Tools', tools: guide.tools || [] },
    { id: 'practice', label: 'Quiz & Practice Tools', tools: shared(PRACTICE_TYPES) },
  ].filter((group) => group.tools.length);
}

export function guideTools(module) {
  return guideGroups(module).flatMap((group) => group.tools);
}

export function exampleChallenge(module) {
  const challengeId = 'challenge-1';
  const entries = [];
  const add = (type, fields, parentId) => {
    const id = `entry-${entries.length + 1}`;
    entries.push({ id, challengeId, parentId, type, ...structuredClone(fields) });
    return id;
  };
  const unit = add('item', SHARED_TOOLS.item.example, null);
  const section = add('item', { title: 'Practice', description: 'A nested section inside Unit 1.' }, unit);
  for (const group of guideGroups(module)) {
    for (const tool of group.tools) {
      if (tool.id === 'item') continue;
      const example = module.guide?.examples?.[tool.id] || tool.example;
      add(tool.id, example, group.id === 'practice' ? section : unit);
      for (const extra of tool.moreExamples || []) add(tool.id, extra, unit);
    }
  }
  add('note', {
    title: 'Next steps',
    content: '<h2>What to do next</h2><ul><li>Review the flashcards in two days.</li><li>Add a diagram image to the Introduction lesson by editing it.</li><li>Upload your reference PDF with Add &gt; Reference.</li></ul>',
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

export function challengePrompt(module) {
  const groups = guideGroups(module);
  const toolRules = groups.map((group) => `${group.label}:\n${group.tools.map((tool) => `- "${tool.id}" (${tool.label}): ${tool.description} ${tool.rules || ''}`.trim()).join('\n')}`).join('\n\n');
  const extra = (module.guide?.promptNotes || []).map((note) => `- ${note}`).join('\n');
  return `Build a Learnium 2 ${module.name} challenge for me by following the data structure below.

My subject and the lessons I want:
[Write your topic, level, goals, and any lessons you want here]

Instructions:
1. Reply with only one valid JSON object in a single code block. Do not add comments inside the JSON.
2. Keep "format" as "${EXPORT_FORMAT}", "formatVersion" as ${EXPORT_VERSION}, and the challenge "moduleId" as "${module.id}". Create exactly one challenge.
3. Give every entry a unique "id" and set its "challengeId" to the challenge "id".
4. Set "parentId" to the "id" of an "item" entry to place content inside it, or to null to place it at the top level. Only "item" entries can contain other entries.
5. Entries appear in the order they are listed. Organise the content into a clear learning sequence.
6. "difficulty" on the challenge is "beginner", "intermediate", or "advanced".
7. Use only the entry types listed below. Use the ones that suit the subject; you do not need to use every type.
8. Write text content only. Do not include images or attached files.
9. Finish with a "note" or "lesson" titled "Next steps" at the top level. Suggest what I should do next and list anything I should add by hand, such as images, reference files, or other materials.
10. Check that facts, answers, and any specialised content are accurate.
${extra ? `\n${module.name} notes:\n${extra}\n` : ''}
Available entry types:

${toolRules}

Example data structure (replace the example content with my subject):

${JSON.stringify(exampleChallenge(module), null, 2)}
`;
}
