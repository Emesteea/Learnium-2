import { COMMON_TYPES, PRACTICE_TYPES } from '../syllabus/utils/index.js';
import { isOutline, preferenceLines, resolveChoice } from './preferences.js';
import { bool, choice, each, fail, isObject, list, richText, str, strings } from './fields.js';
import { headingNumberingOf, pageNumberingOf } from '../syllabus/reading.js';

export const EXPORT_FORMAT = 'chess-notebook-backup';
export const EXPORT_VERSION = 1;
export const ITEM_FORMAT = 'learnium-2-item';
export const ITEM_VERSION = 1;
export const ITEM_ELSEWHERE = 'This file contains a single Item. Open a challenge and choose Import > Import item.';

const RICH_RULES = 'Use simple HTML in "content": <p>, <br>, <h2>, <h3>, <h4>, <strong>, <em>, <u>, <ul>, <ol>, <li>, <blockquote>, <a href="https://...">, <mark data-highlight="yellow|green|pink|blue" data-comment="short comment">, <pre><code>code</code></pre>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <span data-colour="ink|navy|green|red|muted" data-font="serif|sans|mono">, <div class="rich-columns" data-columns="2">, and paragraphs with data-align="left|center|right|justify" or data-spacing="open". Follow my preferences for depth and tone. Do not include images.';

function reading(entry) {
  return { content: richText(str(entry, 'content', { required: true })) };
}

function lessonReading(entry) {
  const numbering = headingNumberingOf(entry.headingNumbering == null || entry.headingNumbering === '' ? 'none' : String(entry.headingNumbering));
  if (entry.headingNumbering != null && entry.headingNumbering !== '' && !['none', '1', '1.1', 'A', 'a'].includes(String(entry.headingNumbering))) {
    fail('"headingNumbering" must be "none", "1", "1.1", or "A".');
  }
  if (entry.pageNumbering != null && entry.pageNumbering !== '' && !['none', '1', '1.1', 'A', 'a'].includes(String(entry.pageNumbering))) {
    fail('"pageNumbering" must be "none", "1", "1.1", or "A".');
  }
  const pageNumbering = pageNumberingOf(entry.pageNumbering);
  let pages;
  if (entry.pages != null) {
    pages = each(list(entry, 'pages', { required: true }), 'pages', (page) => {
      if (!isObject(page)) fail('must be an object.');
      return {
        title: str(page, 'title') || '',
        content: richText(str(page, 'content', { required: true })),
      };
    });
  }
  const content = pages?.length
    ? pages.map((page) => page.content).join('')
    : richText(str(entry, 'content', { required: true }));
  const result = { content };
  if (pages?.length > 1) result.pages = pages.map((page, index) => ({ title: page.title || `Page ${index + 1}`, content: page.content }));
  if (numbering !== 'none') result.headingNumbering = numbering;
  if (pageNumbering !== '1') result.pageNumbering = pageNumbering;
  return result;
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
    rules: `${RICH_RULES} A Note is one page. Write the note with the edit mode options bar. After it is saved, the reading mode options bar can highlight from a dropdown, comment, find, copy the page, and save or discard reading changes.`,
    example: { title: 'Key reminder', content: '<p>Review the main idea of this topic once more tomorrow, then try the practice without looking back at the lesson.</p>' },
    normalize: reading,
  },
  lesson: {
    description: 'Formatted learning material to read and study.',
    rules: `${RICH_RULES} A Lesson may use "content" for one page, or "pages": [{"title":"Page title","content":"<h2>Heading</h2><p>Text.</p>"}] for several pages inside the same lesson. Optional "headingNumbering" is "none", "1", "1.1", or "A". Optional "pageNumbering" is "none", "1", "1.1", or "A", and defaults to "1" so table of contents titles show numbering. When "headingNumbering" is on, headings in that table of contents show their numbers too. Keep each lesson focused on one idea. Pages are parts of one lesson, not separate syllabus entries. Write the lesson with the edit mode options bar. After it is saved, the reading mode options bar can highlight from a dropdown, comment, find, copy the page, and save or discard reading changes. Previous and Next stay in the control bar.`,
    example: {
      title: 'Introduction',
      headingNumbering: '1.1',
      pageNumbering: '1',
      pages: [
        { title: 'What you will learn', content: '<h2>What you will learn</h2><p>Explain the main idea in a few clear sentences, including why it matters.</p><h3>Key points</h3><ul><li>First point, with a short explanation.</li><li>Second point, with a short explanation.</li></ul>' },
        { title: 'Example', content: '<h2>Example</h2><p>Show one worked example and say what the learner should notice.</p><pre><code>short example</code></pre>' },
      ],
    },
    normalize: lessonReading,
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

const lesson = (title, content) => ({ type: 'lesson', title, content });
const check = (title, prompt, answer, explanation) => ({ type: 'quiz', title, instructions: 'Answer before moving on.', questions: [{ kind: 'truefalse', prompt, answer, explanation }] });

// The teaching sequence shown in both examples. A string uses the next example of that type;
// an object adds an extra entry. `guide.exampleFlow` replaces this for a module.
function exampleFlow(module) {
  const tools = guideTools(module).filter((tool) => tool.id !== 'item');
  const unused = tools.flatMap((tool) => [module.guide?.examples?.[tool.id] || tool.example, ...(tool.moreExamples || [])].map((fields) => ({ type: tool.id, fields })));
  const take = (type) => {
    const index = unused.findIndex((row) => row.type === type);
    return index < 0 ? [] : unused.splice(index, 1);
  };
  const custom = module.guide?.exampleFlow;
  const specialised = (module.guide?.tools || []).flatMap((tool) => [tool.id, ...(tool.moreExamples || []).map(() => tool.id)]);
  const steps = custom || [
    'lesson', ...specialised, 'quiz',
    lesson('The next idea', '<h2>Building on the first idea</h2><p>Connect this idea to the one just practised, then explain it.</p><h3>Example</h3><p>Show a worked example of this second idea.</p>'),
    check('Quick check', 'The second idea builds on the first.', 'true', 'Each idea prepares for the one that follows.'),
    'exercise', 'note', 'flashcards',
  ];
  const flow = steps.flatMap((step) => {
    if (typeof step === 'string') return take(step);
    const { type, ...fields } = step;
    return [{ type, fields }];
  });
  return [...flow, ...unused];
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
  const first = add('item', { title: 'First topic', description: 'A nested topic inside Unit 1. Its lessons, examples, and practice follow one another in study order.' }, unit);
  for (const { type, fields } of exampleFlow(module)) add(type, fields, first);
  const nextUnit = add('item', { title: 'Unit 2: Next topic', description: 'A second top-level Item. Use one Item for each later unit.' }, null);
  add('lesson', {
    title: 'What this unit covers',
    content: '<h2>Next topic</h2><p>Build on Unit 1. Give each topic its own nested Item and mix lessons, examples, and practice inside it in the same way.</p>',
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

// One main Item holding every example tool.
export function exampleTopic(module) {
  const entries = [];
  const add = (type, fields, parentId) => {
    const id = `entry-${entries.length + 1}`;
    entries.push({ id, parentId, type, ...structuredClone(fields) });
    return id;
  };
  const main = add('item', { title: 'My topic', description: 'The one main Item for this topic. Everything inside it is in study order.' }, null);
  for (const { type, fields } of exampleFlow(module)) add(type, fields, main);
  add('note', { title: 'Next steps', content: '<p>Review this topic in two days.</p>' }, main);
  return { format: ITEM_FORMAT, formatVersion: ITEM_VERSION, kind: 'generated', moduleId: module.id, data: { entries } };
}

function exampleOutline(module) {
  const example = exampleChallenge(module);
  const row = (id, parentId, title, description) => ({ id, challengeId: 'challenge-1', parentId, type: 'item', title, description });
  example.data.entries = [
    row('entry-1', null, 'Unit 1: Foundations', 'What this unit covers and why it comes first.'),
    row('entry-2', 'entry-1', 'First topic', 'What I will be able to do after this topic.'),
    row('entry-3', null, 'Unit 2: Next topic', 'What this unit covers.'),
    row('entry-4', 'entry-3', 'Second topic', 'What I will be able to do after this topic.'),
  ];
  return example;
}

const line = (value) => String(value || '').replace(/\s+/g, ' ').trim();
const numbered = (rows) => rows.filter(Boolean).map((row, i) => `${i + 1}. ${row}`).join('\n');
const DEFAULT_SOURCES = 'official bodies, universities, standards organisations, and established reference works';

function brief(details, topic) {
  const rows = [
    ['Topic', line(details.topic) || (topic ? '[Write the one topic you want here]' : '[Write your subject and any lessons you want here]')],
    ['Level', line(details.level) || '[beginner, intermediate, or advanced]'],
    ['Goal', line(details.goal) || '[What you want to be able to do]'],
    line(details.language) && ['Language', `Write all content in ${line(details.language)}. Keep JSON keys and fixed values in English.`],
  ].filter(Boolean);
  return rows.map(([label, value]) => `- ${label}: ${value}`).join('\n');
}

function contextText(context) {
  if (!context) return '';
  const covered = (context.covered || []).map(line).filter(Boolean).slice(0, 40);
  const rows = [
    line(context.title) && `- Challenge: ${line(context.title)}`,
    line(context.objective) && `- Challenge objective: ${line(context.objective)}`,
    line(context.description) && `- Challenge description: ${line(context.description).slice(0, 400)}`,
    covered.length && `- Already in this challenge (do not repeat these): ${covered.join('; ')}`,
  ].filter(Boolean);
  return rows.length ? `\nThis topic belongs to my existing challenge:\n${rows.join('\n')}\n` : '';
}

// The Book Philosophy. See docs/handbook/01-product-overview.md.
const CYCLES = {
  mixed: 'explanation, worked example or demonstration, quick check, then practice',
  theory: 'a thorough explanation of that one idea, a worked example or demonstration, a quick check, then practice',
  handson: 'a brief explanation, a short demonstration, then most of the time on practice, with a quick check',
  examples: 'a worked example or demonstration, the explanation drawn from it, a quick check, then practice',
  problems: 'a problem to attempt, the explanation needed to solve it, a worked example, then further practice',
};
const READING_CYCLES = {
  mixed: 'explanation, worked example or demonstration, then a brief recap',
  theory: 'a thorough explanation of that one idea, a worked example or demonstration, then a brief recap',
  handson: 'a brief explanation, a demonstration, then a brief recap',
  examples: 'a worked example or demonstration, the explanation drawn from it, then a brief recap',
  problems: 'a motivating problem, the explanation that solves it, then a brief recap',
};

function bookPhilosophy(values, guide, topic) {
  const part = topic ? 'topic' : 'each topic';
  if (isOutline(values)) {
    return numbered([
      'Plan this course like a well-organised textbook that I can study from start to finish.',
      'Organise units and topics by subject. Never create separate sections for theory and practice or for kinds of activity.',
      'Order units and topics so that each builds on what came before and leads naturally into the next.',
    ]);
  }
  const practice = values.practice !== 'none';
  const cycle = (practice ? CYCLES : READING_CYCLES)[values.approach] || CYCLES.mixed;
  const amount = {
    light: 'Spread the few practice activities through the material, each right after the idea it practises.',
    moderate: 'Keep checks short so that the flow stays brisk. A quick check can be a quiz with one or two questions.',
    heavy: 'Vary the kinds of practice and spread them across the ideas.',
    none: 'Leave out quizzes, flashcards, and exercises, as "My preferences" asks. Keep each example beside its explanation.',
  }[values.practice];
  return numbered([
    `Plan this ${topic ? 'topic' : 'course'} like a well-written interactive textbook that I can study from start to finish in one uninterrupted flow.`,
    `Organise Items by subject. Never collect all the theory in one place and all the ${practice ? 'practice' : 'examples'} in another, and never group entries by tool type. The groups under "Available entry types" only list the tools.`,
    `Teach one idea at a time in this cycle: ${cycle}. Then repeat the cycle for the next idea. Adapt it where a subject truly needs that.`,
    `Put each example${practice ? ' and activity' : ''} directly beside the explanation it belongs to, inside the same Item.`,
    amount,
    guide.studyFlow && practice && `A typical cycle in this discipline: ${guide.studyFlow}`,
    'Order ideas so that each builds on what came before. Link steps with a short transition where it helps, for example by ending a lesson with what comes next.',
    'Keep each continuous study sequence directly inside one Item, and avoid alternating between loose entries and nested Items at the same level. Next in Learnium moves only between entries in the same Item.',
    `End ${part} with a brief recap${practice ? ' and a way to revise it, such as flashcards or a short review' : ''}.`,
  ]);
}

/**
 * Builds an AI prompt. scope: 'challenge' | 'topic'. choice: { preset, values, workflow }.
 * details: { topic, level, goal, language }. context (topic only): { title, objective, description, covered }.
 */
export function buildPrompt(module, { scope = 'challenge', choice, details = {}, context = null } = {}) {
  const guide = module.guide || {};
  const topic = scope === 'topic';
  const { values, workflow } = resolveChoice(choice, scope, guide);
  const outline = isOutline(values);
  const groups = guideGroups(module).map((group) => ({ ...group, tools: group.tools.filter((tool) => !outline || tool.id === 'item') })).filter((group) => group.tools.length);
  const toolRules = groups.map((group) => `${group.label}:\n${group.tools.map((tool) => `- "${tool.id}" (${tool.label}): ${tool.description} ${tool.rules || ''}`.trim()).join('\n')}`).join('\n\n');
  const extra = outline ? '' : (guide.promptNotes || []).map((note) => `- ${note}`).join('\n');
  const what = topic ? 'topic' : 'course';

  const research = numbered([
    `Research this discipline and ${what} on the internet and combine what you find with your own knowledge.`,
    `Prefer the most reliable sources available, such as ${guide.sources || DEFAULT_SOURCES}.`,
    'If you cannot search the web, say so. Cite only pages you actually opened and never invent a source or link.',
    'Explain everything in your own words. Do not copy passages from sources.',
  ]);
  const json = 'one valid JSON object in a single code block, with no comments inside the JSON';
  const steps = workflow === 'quick'
    ? `Do the research and planning yourself${outline ? '' : ', including the exact study order,'} then reply with only ${json}.`
    : numbered([
      `First reply in plain text with a plan: the structure, what I will learn in each part, ${outline ? '' : `${topic ? 'the order of steps' : 'the order of steps in each topic'} and the activities you intend to use, `}and the sources you relied on. Do not write JSON yet. Stop and wait for my reply.`,
      'Revise the plan if I ask for changes.',
      `When I approve, write the material and reply with only ${json}.`,
    ]);

  const teaching = outline
    ? 'Create only the structure of the course: about 4 units, each with 2 to 4 topics. Use only "item" entries. Give each a "description" stating what it covers and what I will be able to do. I will fill in the content later.'
    : numbered([
      'Follow "My preferences" below. They take priority over any general advice about depth, length, structure, or practice elsewhere in this prompt, except that the material must always stay interleaved as the Book Philosophy describes.',
      'Write complete lessons for the chosen depth. Open each with its learning goal and mention a common mistake.',
      'Quiz questions must test only what was taught, and wrong options must be plausible.',
      `Add a "note" titled "Sources" ${topic ? 'inside the main Item' : 'at the top level'} listing the sources with links, or stating that no web sources were consulted.`,
      'Before replying, check facts, quiz answers, IDs, parent links, and any specialised content. Also check that the order of entries follows the Book Philosophy.',
    ]);

  const structure = numbered([
    topic
      ? `Keep "format" as "${ITEM_FORMAT}", "formatVersion" as ${ITEM_VERSION}, "kind" as "generated", and "moduleId" as "${module.id}". Do not add a challenge or any challenge details.`
      : `Keep "format" as "${EXPORT_FORMAT}", "formatVersion" as ${EXPORT_VERSION}, and the challenge "moduleId" as "${module.id}". Create exactly one challenge.`,
    topic ? 'Give every entry a unique "id".' : 'Give every entry a unique "id" and set its "challengeId" to the challenge "id".',
    topic && 'Create exactly ONE main "item" entry with "parentId": null. Every other entry must be inside that main Item, directly or inside a nested Item. Nothing else may have "parentId": null.',
    `Set "parentId" to the "id" of an "item" entry to place content inside it${topic ? '' : ', or to null to place it at the top level'}. Only "item" entries can contain other entries.`,
    'Entries appear in the order they are listed. List them in the exact order I should study them.',
    !topic && '"difficulty" on the challenge is "beginner", "intermediate", or "advanced".',
    !outline && 'Use only the entry types listed below. Use the ones that suit the subject; you do not need to use every type.',
    !outline && 'Write text content only. Do not include images or attached files.',
    topic
      ? 'You may nest Items inside the main Item for subtopics when that helps.'
      : 'Nest Items. Use a top-level Item for each unit and nested Items for topics.',
    !outline && `Finish with a "note" titled "Next steps" ${topic ? 'inside the main Item' : 'at the top level'}. Suggest what I should do next and list anything I should add by hand, such as images or reference files.`,
    'Use the example only as a structure. Replace its subject, titles, and text with my topic.',
  ]);

  const example = topic ? exampleTopic(module) : outline ? exampleOutline(module) : exampleChallenge(module);
  const intro = topic
    ? `Build one self-contained ${module.name} topic for Learnium 2. It will be added as a single Item inside an existing challenge.`
    : `Build ${outline ? 'the outline of ' : ''}a Learnium 2 ${module.name} challenge for me by following the data structure below.`;

  return `${intro}

My request:
${brief(details, topic)}
${topic ? contextText(context) : ''}
Research:
${research}

How to work with me:
${steps}

Book Philosophy (how to organise the material):
${bookPhilosophy(values, guide, topic)}

${outline ? 'What to create:' : 'Teaching standards:'}
${teaching}
${outline ? '' : `\nMy preferences:\n${preferenceLines(values, scope, guide).join('\n')}\n`}
Data rules:
${structure}
${extra ? `\n${module.name} notes:\n${extra}\n` : ''}
Available entry types:

${toolRules}

Example data structure (replace the example content with my subject):

${JSON.stringify(example, null, 2)}
`;
}

export const challengePrompt = (module, options = {}) => buildPrompt(module, { ...options, scope: 'challenge' });

export const repairPrompt = (error) => `Learnium 2 could not import the JSON you gave me. The error was:

${error}

Fix this problem and any similar ones elsewhere in the JSON. Follow the original template rules and keep the rest of the content unchanged. Reply with only the complete corrected JSON in a single code block.`;
