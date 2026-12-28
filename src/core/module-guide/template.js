import { COMMON_TYPES, PRACTICE_TYPES } from '../syllabus/utils/index.js';
import { bool, choice, each, fail, list, richText, str, strings } from './fields.js';

export const EXPORT_FORMAT = 'chess-notebook-backup';
export const EXPORT_VERSION = 1;

const RICH_RULES = 'Use simple HTML in "content": <p>, <br>, <h2>, <h3>, <strong>, <em>, <u>, <ul>, <ol>, <li>, <blockquote>, and <a href="https://...">. Write a complete explanation, a short example, and what the learner should notice. Do not include images.';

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
    example: { title: 'Unit 1: Foundations', description: 'The first unit. Nested Items inside it hold each topic.' },
    normalize: (entry) => ({ description: str(entry, 'description') }),
  },
  note: {
    description: 'A short formatted note for reminders and quick reference.',
    rules: RICH_RULES,
    example: { title: 'Key reminder', content: '<p>Review the main idea of this topic once more tomorrow, then try the practice without looking back at the lesson.</p>' },
    normalize: reading,
  },
  lesson: {
    description: 'Formatted learning material to read and study.',
    rules: RICH_RULES,
    example: {
      title: 'Introduction',
      content: '<h2>What you will learn</h2><p>Explain the main idea in a few clear sentences, including why it matters.</p><h3>Key points</h3><ul><li>First point, with a short explanation.</li><li>Second point, with a short explanation.</li></ul><h3>Example</h3><p>Show one worked example and say what the learner should notice.</p>',
    },
    normalize: reading,
  },
  quiz: {
    description: 'Multiple-choice, true/false, and typed-answer questions with feedback.',
    rules: '"kind" is "mcq", "truefalse", or "typed". An mcq has 2 to 4 "options" and its "answer" exactly matches one of them. A truefalse "answer" is "true" or "false". "accepted" lists other accepted typed answers.',
    example: {
      title: 'Check your understanding',
      instructions: 'Answer each question from the lesson. Read the explanation after you answer.',
      questions: [
        { kind: 'mcq', prompt: 'Which statement matches the main idea of the lesson?', options: ['The correct statement', 'A common mistake', 'An unrelated idea'], answer: 'The correct statement', explanation: 'The lesson explains why this statement is correct and why the other choices miss the main idea.' },
        { kind: 'truefalse', prompt: 'The worked example follows the key points in the lesson.', answer: 'true', explanation: 'The example uses the same points the lesson just taught.' },
        { kind: 'typed', prompt: 'Name the key term from this topic.', answer: 'term', accepted: ['the term'], caseSensitive: false, explanation: 'This is the term introduced in the lesson.' },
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
      cards: [
        { prompt: 'Term', answer: 'The meaning in one clear sentence.', explanation: 'A short extra detail that helps the learner remember it.' },
        { prompt: 'What should you notice in the worked example?', answer: 'The point the example was meant to show.', explanation: 'Recall the example before checking the lesson again.' },
      ],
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
      instructions: 'Explain the main idea in your own words and give one example from the lesson.',
      referenceAnswer: 'A good answer states the main idea, explains why it matters, and gives the example from the lesson.',
      criteria: ['Covers the main idea', 'Gives an example', 'Uses the learner\'s own words'],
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
11. Write complete lessons. Explain the idea, give a worked example, and say what I should notice. A lesson should be detailed enough to study without another source.
12. Nest Items. Use a top-level Item for each unit and nested Items for topics. Place each lesson, note, practice activity, and specialised tool inside the Item it belongs to.
13. After teaching an idea, add practice with a Quiz, Flashcards, or an Exercise when that helps. Put specialised tools in the topic where I will use them.
14. Use the example only as a structure. Replace its subject, titles, and lesson text with my topic. Do not copy the example lessons unless they match what I asked for.
${extra ? `\n${module.name} notes:\n${extra}\n` : ''}
Available entry types:

${toolRules}

Example data structure (replace the example content with my subject):

${JSON.stringify(exampleChallenge(module), null, 2)}
`;
}
