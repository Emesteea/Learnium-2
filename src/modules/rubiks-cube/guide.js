import { bool, fail, object, str, strings } from '../../core/module-guide/fields.js';
import { specialisedGuides } from '../../core/module-guide/template.js';
import { buildCube, CUBE_TYPES } from './data/model.js';
import { DEFAULT_PUZZLE, importedPuzzle } from './puzzles/index.js';

const TEXT_FIELDS = ['setup', 'moves', 'method', 'stage', 'hint', 'question', 'answer', 'mode', 'scrambleMode'];

function normalize(type) {
  return (entry) => {
    const cube = object(entry, 'cube');
    const input = { puzzle: importedPuzzle(str(cube, 'puzzle', { fallback: DEFAULT_PUZZLE })) };
    for (const key of TEXT_FIELDS) input[key] = str(cube, key);
    input.alternatives = strings(cube, 'alternatives');
    input.options = strings(cube, 'options');
    input.inspection = bool(cube, 'inspection');
    try {
      return { instructions: str(entry, 'instructions'), cube: buildCube(type, input) };
    } catch (error) {
      fail(`cube: ${error.message}`);
    }
  };
}

const tools = {
  'interactive-cube': {
    description: 'A cube to turn freely or use to watch a demonstration.',
    rules: '"cube.setup" is an optional starting scramble and "cube.moves" is an optional demonstration.',
    example: { title: 'Explore the cube', instructions: 'Watch the demonstration, then try turning the cube yourself.', cube: { puzzle: '3x3', setup: '', moves: "R U R' U'" } },
  },
  'cube-algorithm': {
    description: 'A move sequence to learn and review.',
    rules: '"cube.moves" is required. "cube.alternatives" lists other sequences. Leave "cube.setup" empty to start from the position the algorithm solves.',
    example: { title: 'Sune', instructions: 'Use this to orient the last layer corners.', cube: { puzzle: '3x3', moves: "R U R' U R U2 R'", setup: '', alternatives: [], method: 'Beginner method', stage: 'Last layer' } },
  },
  'cube-exercise': {
    description: 'Practise performing a solution or recognising a case.',
    rules: '"cube.mode" is "moves" or "recognition". A moves exercise needs a solution in "cube.moves". A recognition exercise needs "cube.question" and "cube.answer", with optional "cube.options".',
    example: { title: 'Insert a corner', instructions: 'Solve the cube from this position.', cube: { puzzle: '3x3', mode: 'moves', setup: '', moves: "R U R' U'", hint: 'Start with the right face.' } },
    moreExamples: [
      { title: 'Recognise the case', instructions: 'Look at the top face.', cube: { puzzle: '3x3', mode: 'recognition', setup: '', moves: "R U R' U R U2 R'", question: 'Which case is this?', answer: 'Sune', options: ['Sune', 'Anti-Sune'], hint: '' } },
    ],
  },
  'cube-timer': {
    description: 'Time your solves and track your results.',
    rules: '"cube.scrambleMode" is "random", "fixed", or "none". A fixed scramble goes in "cube.setup". "cube.inspection" is true or false.',
    example: { title: 'Timed solves', instructions: 'Do five timed solves.', cube: { puzzle: '3x3', scrambleMode: 'random', setup: '', inspection: true, method: 'Beginner method' } },
  },
};
for (const [type, tool] of Object.entries(tools)) tool.normalize = normalize(type);

export const cubeGuide = {
  icon: '◈',
  summary: 'Learn to solve a 3×3 cube with interactive demonstrations, algorithms, exercises, and a timer.',
  introduction: 'The Rubik’s Cube module is a practice space for the 3×3 cube. It includes an interactive cube, an algorithm collection, practice exercises, and a solve timer.',
  purpose: 'Use it to learn your first solve, memorise algorithms, practise recognising cases, and measure your progress.',
  steps: [
    'Create a challenge and choose Rubik’s Cube as its discipline.',
    'Use Add to create an Item for each stage of your method.',
    'Add an Interactive Cube to demonstrate moves and Algorithms for the sequences you want to learn.',
    'Add Cube Exercises to practise performing moves or recognising cases.',
    'Use a Solve Timer to record your solves and follow your times.',
    'Add Lessons and Notes for the steps you are learning. A Note is one quick page. A Lesson can have several pages, headings, heading numbering, page numbering, and a table of contents. Page titles show numbering, and headings show their numbers when heading numbering is on. Write with the edit mode options bar, then use the reading mode options bar to highlight, comment, copy, and save or discard.',
  ],
  tips: [
    'Write moves in standard cube notation, such as R, U\', and F2.',
    'If you leave the starting scramble empty for an algorithm, Learnium sets up the case that algorithm solves.',
  ],
  exampleTitle: 'Beginner cube method',
  exampleCategory: 'Rubik’s Cube',
  sources: 'the World Cube Association and widely recognised solving guides',
  promptNotes: [
    'Keep "cube.puzzle" as "3x3". Write moves in standard notation separated by spaces, such as R U R\' U\' F2.',
    'Use well-known algorithms and check that each sequence is correct.',
    'Write lessons that explain the idea, show the moves, and say what the cube should look like afterwards. Put the matching Interactive Cube, Algorithm, or Exercise in the same Item as the lesson.',
  ],
  studyFlow: 'a lesson on one step, an Interactive Cube or Algorithm that demonstrates it, a Cube Exercise on the same step, then a short review. Use a Solve Timer once I can complete solves.',
  exampleFlow: [
    'lesson', 'interactive-cube', 'quiz', 'note', 'cube-exercise',
    { type: 'lesson', title: 'Orienting the last layer corners', content: '<h2>The Sune algorithm</h2><p>Sune uses the same R and U turns you just practised. It turns the corners of the last layer so that their top colour faces up.</p><h3>What to look for</h3><p>One corner on the top face already shows the top colour, and the other three do not.</p>' },
    'cube-algorithm', 'cube-exercise',
    { type: 'lesson', title: 'Starting a full solve', content: '<h2>The white cross</h2><p>A beginner solve starts with a white cross. Each white edge sits beside the white centre, and its other colour matches the centre on its side.</p>' },
    'exercise', 'flashcards', 'cube-timer',
  ],
  examples: {
    lesson: { title: 'Cube notation', content: '<h2>Reading moves</h2><p>Each letter names a face of the cube. A plain letter turns that face clockwise as you look at it. An apostrophe turns it anticlockwise, and a 2 turns it halfway.</p><h3>Key points</h3><ul><li>R turns the right face clockwise.</li><li>R\' turns the right face anticlockwise.</li><li>R2 turns the right face halfway, in either direction.</li></ul><h3>Example</h3><p>The sequence R U R\' U\' turns the right face, then the top, then undoes those turns in reverse order. Watch each face before you turn the next one.</p>' },
    note: { title: 'Practice tip', content: '<p>Turn slowly and accurately before trying to go faster. Say each move out loud until the notation feels familiar.</p>' },
    quiz: {
      title: 'Notation quiz',
      instructions: 'Answer from the notation lesson, then read each explanation.',
      questions: [
        { kind: 'mcq', prompt: 'Which face does U turn?', options: ['Up', 'Down', 'Front'], answer: 'Up', explanation: 'U stands for Up, the top face.' },
        { kind: 'truefalse', prompt: 'R2 is a half turn of the right face.', answer: 'true', explanation: 'The 2 means two quarter turns, which is a half turn.' },
        { kind: 'typed', prompt: 'Which letter stands for the front face?', answer: 'F', accepted: [], caseSensitive: false, explanation: 'F stands for Front.' },
      ],
    },
    flashcards: { title: 'Notation cards', cards: [
      { prompt: 'L', answer: 'Turn the left face clockwise.', explanation: 'Clockwise as seen when looking at that face.' },
      { prompt: 'R\'', answer: 'Turn the right face anticlockwise.', explanation: 'The apostrophe reverses the usual clockwise turn.' },
    ] },
    exercise: { title: 'Explain the cross', instructions: 'Describe the steps you use to make the white cross, including how you match each edge with its centre.', referenceAnswer: 'Bring each white edge to the top and match its other colour with the matching side centre.', criteria: ['Covers all four edges', 'Mentions matching centres'], responseEnabled: true },
  },
  tools: specialisedGuides(CUBE_TYPES, tools),
};
