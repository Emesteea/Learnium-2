import { choice, each, fail, list, object, str } from '../../core/module-guide/fields.js';
import { specialisedGuides } from '../../core/module-guide/template.js';
import { newCode, starterWeb } from './data/syllabus-data.js';
import { SPECIAL_TYPES } from './data/types.js';
import { UTILITY_OPTIONS } from './features/utilities.js';
import { makeFile, safeUrl, uid, validateFiles } from './utils/index.js';

const UTILITIES = UTILITY_OPTIONS.map(([id]) => id);
const FILE_RULES = 'Each file has a "path" and "content". Use up to 30 files with .html, .css, .js, .json, .md, .svg, or .txt extensions. Name the main page index.html and link other files with relative paths.';

function code(value) {
  const files = each(list(value, 'files', { required: true }), 'files', (file) => {
    if (file.content != null && typeof file.content !== 'string') fail('"content" must be text.');
    return makeFile(str(file, 'path', { required: true }), file.content || '');
  });
  validateFiles(files);
  return newCode(files);
}

function link(web, key) {
  const value = str(web, key);
  if (!value) return '';
  return safeUrl(value) || fail(`"${key}" must be an http or https link.`);
}

const sampleFiles = [
  { path: 'index.html', content: '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>Counter</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1 id="count">0</h1>\n  <button id="add">Add one</button>\n  <script src="script.js"></script>\n</body>\n</html>\n' },
  { path: 'style.css', content: 'body {\n  font-family: Arial, sans-serif;\n  padding: 24px;\n}\n' },
  { path: 'script.js', content: '// Make the button increase the count.\nlet count = 0;\ndocument.querySelector("#add").addEventListener("click", () => {\n  count += 1;\n  document.querySelector("#count").textContent = count;\n});\n' },
];

const tools = {
  'coding-workspace': {
    description: 'A code editor with a live preview for HTML, CSS, and JavaScript.',
    rules: `Put the code in "web.code.files". ${FILE_RULES} Put instructions in code comments or in a Lesson placed before the workspace.`,
    example: { title: 'Build a counter', web: { code: { files: sampleFiles } } },
    normalize(entry) {
      const web = object(entry, 'web', { required: true });
      return { web: { code: code(object(web, 'code', { required: true })) } };
    },
  },
  project: {
    description: 'A larger build with tasks, milestones, documentation, and an optional code editor.',
    rules: '"web.kind" is "internal" to build in Learnium or "external" to build on your own computer. "web.tasks" lists tasks with a "title" and optional "milestone". Internal projects can include "web.code.files".',
    example: {
      title: 'Personal portfolio',
      description: 'Build a one-page portfolio website.',
      web: {
        kind: 'internal',
        repositoryUrl: '',
        deploymentUrl: '',
        tasks: [
          { title: 'Write the page structure', milestone: 'First version' },
          { title: 'Style the layout', milestone: 'First version' },
        ],
        documentation: 'Keep the layout responsive.',
        code: { files: [{ path: 'index.html', content: '<h1>My portfolio</h1>\n' }] },
      },
    },
    normalize(entry) {
      const web = object(entry, 'web');
      const kind = choice(web, 'kind', ['internal', 'external'], 'internal');
      const tasks = list(web, 'tasks').map((task) => (typeof task === 'string' ? { title: task } : task));
      return {
        description: str(entry, 'description'),
        web: {
          kind,
          repositoryUrl: link(web, 'repositoryUrl'),
          deploymentUrl: link(web, 'deploymentUrl'),
          tasks: each(tasks, 'tasks', (task) => ({
            id: uid(), title: str(task, 'title', { required: true }), milestone: str(task, 'milestone'), completed: false,
          })),
          documentation: str(web, 'documentation'),
          code: web.code != null ? code(object(web, 'code', { required: true })) : kind === 'internal' ? newCode(starterWeb()) : null,
        },
      };
    },
  },
  'developer-utility': {
    description: 'A small helper for JSON, URL encoding, Base64, or timestamps.',
    rules: `"web.utility" is one of: ${UTILITIES.join(', ')}. "web.input" is optional starting text.`,
    example: { title: 'Format JSON', web: { utility: 'json', input: '{"name":"Learnium","topics":["HTML","CSS"]}' } },
    normalize(entry) {
      const web = object(entry, 'web');
      if (web.input != null && typeof web.input !== 'string') fail('"input" must be text.');
      return { web: { utility: choice(web, 'utility', UTILITIES, 'json'), input: web.input || '' } };
    },
  },
};

export const webGuide = {
  icon: '⌨',
  summary: 'Learn HTML, CSS, and JavaScript by writing code, running it, and building projects.',
  introduction: 'The Web Development module combines lessons with a built-in code editor and live preview. You can study a concept, try it in code, and apply it in a project within the same challenge.',
  purpose: 'Use it to learn front-end web development step by step, practise coding, and keep track of the projects you build.',
  steps: [
    'Create a challenge and choose Web Development as its discipline.',
    'Use Add to create an Item for each topic, such as HTML, CSS, or JavaScript.',
    'Add Lessons to explain a concept and a Coding Workspace to try it. A Lesson can have several pages. Table of contents titles show page numbering, and headings show their numbers when heading numbering is on. Write the Note or Lesson with the edit mode options bar, use a code block for a short example, then use the reading mode options bar to highlight, comment, copy, and save or discard.',
    'Edit the code in a Coding Workspace and run it to see the result in the preview.',
    'Create a Project for a larger build and break it into tasks.',
    'Use Import to bring in existing code files.',
  ],
  tips: [
    'Code runs in the browser. Use plain HTML, CSS, and JavaScript.',
    'Choose to build a Project on your own computer when it needs tools that run outside the browser.',
  ],
  exampleTitle: 'Web development basics',
  exampleCategory: 'Web Development',
  sources: 'MDN Web Docs, web standards, and official documentation',
  promptNotes: [
    'Use plain HTML, CSS, and JavaScript that runs directly in a browser without a build step.',
    'Escape quotes and line breaks correctly inside JSON strings.',
    'Write lessons that explain the idea, show a short code example in the lesson text, and say what the learner should notice. Put a Coding Workspace after the lesson so the learner can try the same idea.',
    'Place a Project in its own Item, with tasks that follow the lessons already taught.',
  ],
  studyFlow: 'a lesson with a short code example, a Coding Workspace to try the same idea, a short quiz, then an exercise. A larger Project follows the topics it builds on.',
  exampleFlow: [
    'lesson', 'quiz',
    { type: 'lesson', title: 'Responding to a click', content: '<h2>Making a page respond</h2><p>JavaScript can listen for a click and then update the page.</p><h3>Example</h3><p>A counter keeps a number in a variable, adds one on each click, and writes the new value into the page. Try it in the workspace that follows.</p>' },
    'coding-workspace', 'note',
    { type: 'lesson', title: 'Storing data as JSON', content: '<h2>JSON</h2><p>JSON is a text format for data, written as names and values inside braces. Formatting it on separate lines makes it easier to read.</p>' },
    'developer-utility', 'exercise', 'project', 'flashcards',
  ],
  examples: {
    lesson: { title: 'How a web page works', content: '<h2>Three languages</h2><p>A page in the browser is built from three languages that work together.</p><ul><li><strong>HTML</strong> gives the page its structure, such as headings, paragraphs, and buttons.</li><li><strong>CSS</strong> styles that structure: colours, spacing, and layout.</li><li><strong>JavaScript</strong> makes the page respond, for example when someone clicks a button.</li></ul><h3>Example</h3><p>A heading written as h1 is structure. A rule that makes that heading blue is style. A script that changes the heading text after a click is behaviour.</p>' },
    note: { title: 'Debugging tip', content: '<p>Read the first error in the console before changing your code. Fix that error, reload, and only then look at the next one.</p>' },
    quiz: {
      title: 'Web basics quiz',
      instructions: 'Answer from the lesson, then read each explanation.',
      questions: [
        { kind: 'mcq', prompt: 'Which language styles a web page?', options: ['HTML', 'CSS', 'JavaScript'], answer: 'CSS', explanation: 'CSS controls how elements look. HTML provides the structure, and JavaScript adds behaviour.' },
        { kind: 'truefalse', prompt: 'JavaScript can change the content of a page.', answer: 'true', explanation: 'JavaScript can update elements on the page after it has loaded.' },
        { kind: 'typed', prompt: 'Which HTML element is the main heading?', answer: 'h1', accepted: ['<h1>'], caseSensitive: false, explanation: 'h1 is the top-level heading.' },
      ],
    },
    flashcards: { title: 'Web terms', cards: [
      { prompt: 'DOM', answer: 'The tree of objects that represents a web page.', explanation: 'JavaScript uses it to read and change the page.' },
      { prompt: 'What does HTML provide?', answer: 'The structure of the page.', explanation: 'Headings, paragraphs, links, and buttons are HTML.' },
    ] },
    exercise: { title: 'Plan a page', instructions: 'List the sections you would include on a portfolio page and say which language would create the structure.', referenceAnswer: 'Header, about, projects, and contact. HTML creates that structure.', criteria: ['Has a clear purpose', 'Lists the main sections', 'Mentions HTML for structure'], responseEnabled: true },
  },
  tools: specialisedGuides(SPECIAL_TYPES, tools),
};
