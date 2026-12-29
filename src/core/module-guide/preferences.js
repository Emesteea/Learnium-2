// Preferences for AI templates. Each option is defined once; `topic` overrides the wording
// for the single-topic template. `scope` is 'challenge' or 'topic'.

const option = (id, label, text, extra = {}) => ({ id, label, text, ...extra });

export const SETTINGS = [
  { id: 'purpose', label: 'Purpose', options: [
    option('scratch', 'Learn from scratch', 'Assume I am new to this. Introduce every term and prerequisite before using it.'),
    option('build', 'Build on basics', 'Assume I know the basics. Skip elementary explanations and focus on the next stage.'),
    option('exam', 'Exam preparation', 'Prepare me for an exam. Stress what is commonly tested, typical question formats, and frequent traps.'),
    option('revision', 'Quick revision', 'Help me revise what I have studied. Use compact summaries, key facts, and recall prompts.'),
    option('project', 'Practical project', 'Organise the material around producing a concrete result, with milestones and a final deliverable.'),
    option('outline', 'Outline only', 'Create only the structure of the course.', { only: 'challenge' }),
  ] },
  { id: 'approach', label: 'Approach', options: [
    option('mixed', 'Mixed', 'Combine explanation, examples, and practice for each idea.'),
    option('theory', 'Theory first', 'Explain each concept and its principles thoroughly before I apply that concept.'),
    option('handson', 'Hands-on', 'Keep explanations brief and let me learn mainly by doing tasks.'),
    option('examples', 'Example-led', 'Start from concrete worked examples and draw the general idea out of them.'),
    option('problems', 'Problem-solving', 'Open each topic with a problem and teach the ideas needed to solve it.'),
  ] },
  { id: 'depth', label: 'Depth', options: [
    option('overview', 'Overview', 'Cover only the essentials in short lessons.'),
    option('balanced', 'Balanced', 'Explain each idea clearly with one worked example.'),
    option('detailed', 'Detailed', 'Explain the reasoning behind each idea, give several examples, and cover common edge cases.'),
    option('comprehensive', 'Comprehensive', 'Go as deep as is useful: background, reasoning, variations, edge cases, and connections to related ideas.'),
  ] },
  { id: 'size', label: 'Size', options: [
    option('short', 'Short', 'Create about 2 units.', { topic: 'Create 1 to 2 lessons.' }),
    option('medium', 'Medium', 'Create about 4 units.', { topic: 'Create 3 to 4 lessons.' }),
    option('long', 'Long', 'Create about 6 units.', { topic: 'Create 5 to 6 lessons.' }),
  ] },
  { id: 'practice', label: 'Practice', options: [
    option('light', 'Light', 'Add a little practice, about one short activity per unit, placed beside the idea it practises.', { topic: 'Add one short practice activity.' }),
    option('moderate', 'Moderate', 'Add a practice activity for each main idea.'),
    option('heavy', 'Heavy', 'Add varied practice after every lesson, mixing quizzes, flashcards, exercises, and suitable specialised tools.'),
    option('none', 'None', 'Do not add quizzes, flashcards, or exercises.'),
  ] },
  { id: 'tone', label: 'Tone', options: [
    option('clear', 'Clear and neutral', 'Write plainly and neutrally.'),
    option('friendly', 'Friendly', 'Write in a warm, conversational way and address me directly.'),
    option('professional', 'Professional', 'Write in a precise, businesslike tone with workplace examples where they fit.'),
    option('academic', 'Academic', 'Write formally, use correct terminology, and note where experts disagree.'),
    option('encouraging', 'Encouraging', 'Write supportively, in small steps, and reassure me about difficult parts.'),
    option('simple', 'Simple', 'Use short sentences and everyday words, suitable for younger learners or language learners.'),
  ] },
];

export const WORKFLOWS = [['guided', 'Guided'], ['quick', 'Quick']];

const preset = (id, label, [purpose, approach, depth, size, practice, tone], extra = {}) =>
  ({ id, label, values: { purpose, approach, depth, size, practice, tone }, ...extra });

export const PRESETS = [
  preset('standard', 'Standard', ['scratch', 'mixed', 'balanced', 'medium', 'moderate', 'clear'], { topic: { depth: 'detailed' } }),
  preset('overview', 'Quick overview', ['scratch', 'mixed', 'overview', 'short', 'light', 'clear']),
  preset('beginner', 'Beginner friendly', ['scratch', 'examples', 'balanced', 'medium', 'moderate', 'encouraging']),
  preset('deep', 'Deep dive', ['build', 'theory', 'comprehensive', 'medium', 'moderate', 'academic']),
  preset('handson', 'Hands-on practice', ['build', 'handson', 'balanced', 'medium', 'heavy', 'friendly']),
  preset('exam', 'Exam preparation', ['exam', 'mixed', 'detailed', 'medium', 'heavy', 'clear']),
  preset('revision', 'Quick revision', ['revision', 'mixed', 'overview', 'short', 'moderate', 'clear']),
  preset('outline', 'Outline only', ['outline'], { only: 'challenge' }),
];

// [when setting, is value, then setting, blocked values, only scope]
const RULES = [
  ['purpose', 'exam', 'practice', ['none']],
  ['purpose', 'revision', 'depth', ['comprehensive']],
  ['purpose', 'revision', 'size', ['long']],
  ['purpose', 'project', 'approach', ['theory', 'examples']],
  ['purpose', 'scratch', 'approach', ['problems']],
  ['depth', 'overview', 'practice', ['heavy']],
  ['depth', 'comprehensive', 'size', ['long'], 'challenge'],
];

const inScope = (row, scope) => !row.only || row.only === scope;
const setting = (id) => SETTINGS.find((row) => row.id === id);
export const optionsFor = (id, scope) => setting(id).options.filter((row) => inScope(row, scope));
export const optionLabel = (id, value) => setting(id)?.options.find((row) => row.id === value)?.label || '';

// A module guide may add `presets` and override wording in `preferenceText['setting.option']`.
export const presetsFor = (scope, guide = {}) => [...PRESETS, ...(guide.presets || [])].filter((row) => inScope(row, scope));

export function blockedReason(id, value, values, scope) {
  for (const [from, is, to, blocked, only] of RULES) {
    if (to === id && values[from] === is && blocked.includes(value) && (!only || only === scope)) return `Not available with ${optionLabel(from, is)}`;
  }
  return '';
}

export const isOutline = (values) => values?.purpose === 'outline';

function presetValues(row, scope) {
  return { ...row.values, ...(scope === 'topic' ? row.topic : {}) };
}

export const defaultsFor = (scope) => presetValues(PRESETS[0], scope);

// Complete, valid values. Invalid or conflicting choices fall back to a default.
export function resolveValues(values = {}, scope = 'challenge') {
  const defaults = defaultsFor(scope);
  const result = {};
  for (const { id } of SETTINGS) {
    const allowed = optionsFor(id, scope).map((row) => row.id).filter((value) => !blockedReason(id, value, result, scope));
    result[id] = [values?.[id], defaults[id]].find((value) => allowed.includes(value)) || allowed[0];
    if (isOutline(result)) break;
  }
  return result;
}

// Normalises a stored or chosen selection: { preset, values, workflow }.
export function resolveChoice(choice, scope = 'challenge', guide = {}) {
  const workflow = choice?.workflow === 'quick' ? 'quick' : 'guided';
  if (choice?.preset === 'custom') return { preset: 'custom', values: resolveValues(choice.values, scope), workflow };
  const presets = presetsFor(scope, guide);
  const row = presets.find((item) => item.id === choice?.preset) || presets[0];
  return { preset: row.id, values: resolveValues(presetValues(row, scope), scope), workflow };
}

export function choiceSummary(choice, guide = {}) {
  if (choice.preset !== 'custom') return [...PRESETS, ...(guide.presets || [])].find((row) => row.id === choice.preset)?.label || 'Standard';
  const { values } = choice;
  return isOutline(values) ? 'Custom · Outline only' : `Custom · ${optionLabel('depth', values.depth)} · ${optionLabel('tone', values.tone)}`;
}

export function preferenceLines(values, scope, guide = {}) {
  return SETTINGS.filter(({ id }) => values[id]).map(({ id, label, options }) => {
    const row = options.find((item) => item.id === values[id]);
    const text = guide.preferenceText?.[`${id}.${row.id}`] || (scope === 'topic' && row.topic) || row.text;
    return `- ${label}: ${row.label}. ${text}`;
  });
}
