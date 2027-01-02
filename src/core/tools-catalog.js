import { getModule, listDisciplines } from './modules.js';
import { SHARED_TOOLS } from './module-guide/template.js';
import { COMMON_TYPES, PRACTICE_TYPES, isSharedType } from './syllabus/utils/index.js';
import { escapeHtml as esc, naturalCompare } from './utils.js';
import { viewSwitcher, viewTableHead } from './views.js';

const REFERENCE = {
  description: 'A file you upload, such as a PDF or document. Add these yourself after importing.',
};

export const ADDED_IN_CHALLENGE = 'Added inside a challenge.';
export const IMPORTED_IN_CHALLENGE = 'Imported inside a challenge.';

// Catalog copy for shared tools. First sentences match the Modules guide.
// Further sentences come from the Modules guides, the user guide, and the tool itself.
const SHARED_EXPLAIN = {
  item: {
    how: [
      'Groups other content into a section. Items can contain other Items.',
      'Use Items to group content, and nest Items as deeply as you need.',
    ],
    use: [
      'Open a challenge and use Add to create Items for the main topics.',
      'Add Lessons, Notes, Reference files, Quizzes, Flashcards, Exercises, and any Specialised Tools inside an Item.',
      'You can create several Items at once by entering one title per line.',
      'Items can contain other Items.',
      'Mark content complete as you work through it.',
    ],
  },
  note: {
    how: [
      'A short formatted note for reminders and quick reference.',
      'A Note stays one scrollable page. The edit mode options bar writes formatted text, tables, images you can resize and place, paragraph and column settings, text colour, a few fonts, code blocks, find and replace, and a copy of the page. After you save, the reading mode options bar can highlight from a dropdown, add a short comment, find text, copy the page, and save or discard those reading changes.',
    ],
    use: [
      'Open a challenge or an Item and choose Add → Note.',
      'Add Lessons and Notes inside each topic.',
      'Write the note with the edit mode options bar. You can insert a link or an image, paste a table from Word or Excel, set paragraph alignment, and use two columns. The options bar stays above the content while you write.',
      'Choose Code to turn the selection into a code block, or choose Code first and type in the block. Choose Code again to leave the block. Each code block has its own copy control, and the code text is green. Use Find to replace text while editing. Copy on the options bar copies the whole page.',
      'After you save, use the reading mode options bar. Choose a colour from Highlight, or add a short comment. A comment appears as a small icon above the selected word. Click the icon to read it, click elsewhere or scroll to hide it, and use the lock on the comment plate to keep it open. Those reading changes stay until you choose the Save or Discard icons on that options bar. A Note has one page, so it shows no Previous and Next, including no page count.',
      'Open the note and choose Mark as studied when you have finished with it.',
    ],
  },
  lesson: {
    how: [
      'Formatted learning material to read and study.',
      'A Lesson can hold several scrollable pages inside one lesson. Pages are parts of that lesson, not separate syllabus entries. The edit mode options bar writes formatted text, tables, images you can resize and place, paragraph and column settings, text colour, a few fonts, code blocks, heading levels, heading numbering, page numbering, find and replace, and a copy of the page. After you save, the reading mode options bar can highlight from a dropdown, comment, find, copy, and save or discard reading changes. Previous and Next stay in the control bar.',
    ],
    use: [
      'Open a challenge or an Item and choose Add → Lesson.',
      'Add Lessons inside each topic.',
      'Keep each lesson focused on one idea. Add pages when the lesson needs more than one scrollable page. Existing single-page lessons keep working.',
      'Use heading levels and choose heading numbering and page numbering: none, 1, 1.1, or A. Page titles in the table of contents show page numbering. When heading numbering is on, headings in that table of contents show their numbers too. Write the lesson with the edit mode options bar, including tables, images, colour, fonts, find and replace, and copy.',
      'Study the lesson page by page with Previous and Next in the control bar at the bottom of the right panel. Those controls are not repeated above the lesson. The table of contents scrolls above that bar. On a phone, open Contents.',
      'After you save the lesson, use the reading mode options bar to highlight from the dropdown or add a short comment. Each comment sits as a small icon above the selected word. Those reading changes stay until you choose the Save or Discard icons. Copy on the options bar copies the current page, and each code block has its own copy control.',
      'Study this lesson and mark it complete when ready.',
    ],
  },
  material: {
    how: [
      'A file you upload, such as a PDF or document. Add these yourself after importing.',
      'A Reference holds one TXT, PDF, DOCX, XLSX, or XLS file, up to 25 MB.',
      'Learnium previews the file and lets you download the original.',
    ],
    use: [
      'Open a challenge or an Item and choose Add → Reference, then choose the file.',
      'Upload files with Reference, or use Import to bring in content in bulk.',
      'Open the Reference to preview it, download the original, or mark it as read.',
    ],
  },
  quiz: {
    how: [
      'Multiple-choice, true/false, and typed-answer questions with feedback.',
      'Feedback appears after each submitted answer. Questions can include an optional explanation.',
    ],
    use: [
      'Open a challenge or an Item and choose Add → Quiz.',
      'Add Quizzes to practise what you learned.',
      'Give the quiz a title, optional instructions, and one or more questions.',
      'A multiple-choice question needs at least two choices, and the form allows up to four. A true/false answer is True or False. A typed question can list other accepted answers.',
      'Open the quiz and choose Start quiz. Submit an answer to see the feedback, then continue.',
    ],
  },
  flashcards: {
    how: [
      'A deck of cards for recall practice.',
      'Each card has a prompt and an answer, with an optional explanation.',
      'You review the deck and rate each card Again, Hard, or Got it.',
    ],
    use: [
      'Open a challenge or an Item and choose Add → Flashcards.',
      'Add Flashcards to practise what you learned. Each card needs a prompt and an answer.',
      'Open the deck and choose Start review. Recall the answer, show it, then rate your recall.',
      'Review flashcards over several days to remember them for longer.',
    ],
  },
  exercise: {
    how: [
      'An open-ended task that the learner reviews against a reference answer and criteria.',
      'An Exercise has instructions, an optional reference answer, and criteria for assessing your own work.',
    ],
    use: [
      'Open a challenge or an Item and choose Add → Exercise.',
      'Add Exercises to practise what you learned.',
      'Write the instructions. You can add a reference answer, self-check criteria, and a private response area.',
      'Open the exercise, start it, work through the task, then finish and review. Mark the attempt Completed or Needs more work. This is self-review, not an automatic score.',
    ],
  },
};

// Extra catalog sentences for current Specialised Tools. Descriptions stay on the module guide or type.
const SPECIALISED_EXPLAIN = {
  chess: {
    puzzle: {
      how: [
        'A position to solve by finding the right moves.',
        'The starting position uses FEN, and the solution uses PGN.',
        'In Solve mode, play the saved moves. You can use a hint or reveal a move when needed.',
      ],
      use: [
        'Open a Chess challenge or Item and choose Add → Puzzle.',
        'Enter the starting position in FEN and the solution moves in PGN.',
        'Check that the side to solve in a puzzle matches the side to move in its FEN.',
        'Open the Puzzle and choose Solve. Play the moves, and use Hint or Reveal move when you need them.',
        'Use Analyse to explore legal moves, add comments, and mark the board with arrows and circles.',
        'Use Import to bring in existing chess material in bulk.',
      ],
    },
    line: {
      how: [
        'An opening or move sequence to learn and practise.',
        'Lines always begin from the standard starting position.',
        'Moves use PGN. Training follows the main line of the PGN, so save alternative branches as separate Lines.',
      ],
      use: [
        'Open a Chess challenge or Item and choose Add → Line.',
        'Enter the moves in PGN and choose the side to train.',
        'Open the Line and choose Train. Play the saved moves for your side. You can use a hint or reveal a move when needed.',
        'Use Analyse to explore legal moves, add comments, and mark the board with arrows and circles.',
      ],
    },
    diagram: {
      how: [
        'A board position with an explanation.',
        'The position uses FEN. The caption explains it.',
      ],
      use: [
        'Open a Chess challenge or Item and choose Add → Diagram.',
        'Enter the position in FEN and write the caption.',
        'Open the Diagram to view the position, or choose Analyse to explore legal moves, add comments, and mark the board with arrows and circles.',
      ],
    },
    game: {
      how: [
        'A complete game to replay and analyse.',
        'The game uses PGN. You can show the player names.',
      ],
      use: [
        'Open a Chess challenge or Item and choose Add → Game.',
        'Enter the game in PGN, including any headers, and choose the side to train.',
        'Open the Game to replay it in Train mode, or choose Analyse to explore legal moves, add comments, and mark the board with arrows and circles.',
        'Chess does not include an engine that evaluates positions.',
      ],
    },
  },
  'web-development': {
    'coding-workspace': {
      how: [
        'A code editor with a live preview for HTML, CSS, and JavaScript.',
        'You can edit the files, run the code, view the preview and console output, and save checkpoints.',
        'Workspaces save automatically.',
      ],
      use: [
        'Open a Web Development challenge or Item and choose Add → Coding Workspace.',
        'Add a Coding Workspace after a Lesson so you can try the idea.',
        'Edit the code and choose Run to see the result in the preview. Console output appears beside the preview.',
        'Use More options to save a checkpoint, add files, or turn Auto-run on.',
        'Code runs in the browser. Use plain HTML, CSS, and JavaScript.',
      ],
    },
    project: {
      how: [
        'A larger build with tasks, milestones, documentation, and an optional code editor.',
        'A Project can track work in Learnium or on your own computer, with optional repository and deployment links.',
      ],
      use: [
        'Open a Web Development challenge or Item and choose Add → Project.',
        'Create a Project for a larger build and break it into tasks.',
        'Choose Here in Learnium to build with the code editor, or On my computer when the work needs tools that run outside the browser.',
        'Mark tasks complete as you finish them, and keep notes in the documentation.',
      ],
    },
    'developer-utility': {
      how: [
        'A small helper for JSON, URL encoding, Base64, or timestamps.',
        'JSON can be formatted, minified, or validated. URL encoding and Base64 can be encoded or decoded. A timestamp can be converted from Unix time or a date.',
      ],
      use: [
        'Open a Web Development challenge or Item and choose Add → Developer Utility.',
        'Choose JSON, URL encoding, Base64, or Timestamp.',
        'Enter the starting text if you want it saved with the utility.',
        'Open the utility, type or paste the input, and choose an action. Copy the output if you need it.',
      ],
    },
    'code-files': {
      how: [
        'Creates a Coding Workspace from selected text files.',
        'Import → Code files creates a Coding Workspace from selected files.',
      ],
      use: [
        'Open a Web Development challenge or Item and choose Import → Code files.',
        'Choose HTML, CSS, JavaScript, or other supported text files. They are added together as one Coding Workspace.',
        'Give the workspace a title, then import the files.',
        'Open the new Coding Workspace to edit and run the code.',
      ],
    },
  },
  'rubiks-cube': {
    'interactive-cube': {
      how: [
        'A cube to turn freely or use to watch a demonstration.',
        'You can turn the cube, scramble it, undo moves, play a sequence, and save moves as a note.',
        'The current position is saved automatically.',
      ],
      use: [
        'Open a Rubik’s Cube challenge or Item and choose Add → Interactive Cube.',
        'Add an Interactive Cube to demonstrate moves.',
        'You can set a starting scramble and optional demonstration moves.',
        'Write moves in standard cube notation, such as R, U\', and F2.',
        'Turn the cube, play the demonstration, or enter a sequence and choose Play sequence.',
      ],
    },
    'cube-algorithm': {
      how: [
        'A move sequence to learn and review.',
        'An Algorithm stores a preferred sequence and alternatives, plays a demonstration, and records familiarity.',
        'If you leave the starting scramble empty for an algorithm, Learnium sets up the case that algorithm solves.',
      ],
      use: [
        'Open a Rubik’s Cube challenge or Item and choose Add → Algorithm.',
        'Add Algorithms for the sequences you want to learn.',
        'Enter the algorithm in standard cube notation. You can add alternative algorithms, a method, and a stage.',
        'Open the Algorithm to watch the demonstration, choose an alternative, and record how well you know it.',
      ],
    },
    'cube-exercise': {
      how: [
        'Practise performing a solution or recognising a case.',
        'A Cube Exercise can ask you to perform moves on the cube or answer a recognition question. Attempts are saved.',
      ],
      use: [
        'Open a Rubik’s Cube challenge or Item and choose Add → Cube Exercise.',
        'Add Cube Exercises to practise performing moves or recognising cases.',
        'Choose Perform moves on the cube and enter the solution, or choose Recognise a case and enter the question and answer.',
        'Write moves in standard cube notation, such as R, U\', and F2.',
        'Open the exercise, try the solution or answer, and use the hint or solution if you need them.',
      ],
    },
    'cube-timer': {
      how: [
        'Time your solves and track your results.',
        'A Solve Timer records solves and shows history and averages.',
        'You can use a new random scramble, a fixed scramble, or no scramble, and optional 15-second inspection.',
      ],
      use: [
        'Open a Rubik’s Cube challenge or Item and choose Add → Solve Timer.',
        'Use a Solve Timer to record your solves and follow your times.',
        'Choose the scramble type and whether to use inspection.',
        'Open the timer, start a solve, and review the history and averages afterwards.',
      ],
    },
  },
};

function unique(lines) {
  const seen = new Set();
  return lines.filter((line) => {
    const text = String(line || '').trim();
    if (!text || seen.has(text)) return false;
    seen.add(text);
    return true;
  });
}

function mentioned(line, tool) {
  const names = [tool.label, tool.plural].filter(Boolean).map((name) => name.toLowerCase());
  const text = String(line || '').toLowerCase();
  return names.some((name) => text.includes(name));
}

function fallbackUse(module, tool) {
  const steps = (module?.guide?.steps || []).filter((step) => mentioned(step, tool));
  const tips = (module?.guide?.tips || []).filter((tip) => mentioned(tip, tool));
  return unique([...steps, ...tips]);
}

function sharedEntry(type) {
  const guide = type.id === 'material' ? REFERENCE : SHARED_TOOLS[type.id];
  const explain = SHARED_EXPLAIN[type.id] || {};
  const how = unique(explain.how || [guide?.description || '']);
  return {
    id: type.id,
    label: type.label,
    description: how[0] || guide?.description || '',
    how,
    use: unique(explain.use || fallbackUse(getModule('general-learning'), type)),
    note: ADDED_IN_CHALLENGE,
    href: '#/modules',
  };
}

function specialisedTypes(module) {
  const byId = new Map();
  for (const type of module.types || []) {
    if (!isSharedType(type.id)) byId.set(type.id, type);
  }
  for (const tool of module.guide?.tools || []) {
    const current = byId.get(tool.id) || {};
    byId.set(tool.id, { ...tool, ...current, label: current.label || tool.label, description: tool.description || current.description || '' });
  }
  return [...byId.values()];
}

function specialisedEntry(module, type) {
  const importOnly = Boolean(type.importOnly);
  const extra = SPECIALISED_EXPLAIN[module.id]?.[type.id] || {};
  const how = unique(extra.how || [type.description || '']);
  const use = unique(extra.use?.length ? extra.use : fallbackUse(module, type));
  return {
    id: type.id,
    label: type.label,
    description: how[0] || type.description || '',
    how,
    use,
    importOnly,
    note: importOnly ? IMPORTED_IN_CHALLENGE : ADDED_IN_CHALLENGE,
    href: `#/modules/${module.id}`,
  };
}

export function catalogModules() {
  return listDisciplines()
    .filter((item) => item.available)
    .map((item) => getModule(item.id))
    .filter(Boolean);
}

export function toolsCatalog() {
  return {
    common: COMMON_TYPES.map(sharedEntry),
    practice: PRACTICE_TYPES.map(sharedEntry),
    specialised: catalogModules().map((module) => ({
      id: module.id,
      name: module.name,
      href: `#/modules/${module.id}`,
      tools: specialisedTypes(module).map((type) => specialisedEntry(module, type)),
    })),
  };
}

function listMarkup(lines, kind) {
  if (!lines.length) return '';
  if (kind === 'use') return `<ol class="tools-catalog-steps">${lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ol>`;
  return lines.map((line) => `<p>${esc(line)}</p>`).join('');
}

export const TOOL_FILTERS = [
  ['all', 'All tools'],
  ['added', 'Added inside a challenge'],
  ['import', 'Import only'],
];

export const TOOL_SORTS = [
  ['default', 'Default order'],
  ['name-asc', 'Name A–Z'],
  ['name-desc', 'Name Z–A'],
];

export function catalogTools(catalog = toolsCatalog()) {
  const shared = (tool, group, groupLabel) => ({
    ...tool,
    key: `${group}:${tool.id}`,
    group,
    groupLabel,
    discipline: '',
    disciplineName: '',
  });
  return [
    ...catalog.common.map((tool) => shared(tool, 'common', 'Common Tools')),
    ...catalog.practice.map((tool) => shared(tool, 'practice', 'Quiz & Practice Tools')),
    ...catalog.specialised.flatMap((module) => module.tools.map((tool) => ({
      ...tool,
      key: `specialised:${module.id}:${tool.id}`,
      group: 'specialised',
      groupLabel: 'Specialised Tools',
      discipline: module.id,
      disciplineName: module.name,
    }))),
  ];
}

export function browseTools(tools, { search = '', filter = 'all', sort = 'default', group = '' } = {}) {
  const words = String(search).toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = (tool, fields) => {
    const text = fields.join(' ').toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  };
  const allowed = tools.filter((tool) => {
    if (group && tool.group !== group) return false;
    if (filter === 'import' && !tool.importOnly) return false;
    if (filter === 'added' && tool.importOnly) return false;
    return true;
  });
  const named = words.length ? allowed.filter((tool) => matches(tool, [tool.label, tool.description, tool.groupLabel, tool.disciplineName])) : allowed;
  const found = named.length ? named : allowed.filter((tool) => matches(tool, [tool.label, tool.description, tool.groupLabel, tool.disciplineName, ...(tool.how || []), ...(tool.use || [])]));
  const byName = (a, b) => naturalCompare(a.label, b.label);
  if (sort === 'name-asc') found.sort(byName);
  else if (sort === 'name-desc') found.sort((a, b) => byName(b, a));
  return found;
}

function toolMarkup(tool) {
  const importOnly = tool.importOnly ? ' <span class="tools-catalog-flag">Import only</span>' : '';
  const place = tool.disciplineName || tool.groupLabel || '';
  return `<li class="tools-catalog-tool" data-tool="${esc(tool.id)}" data-tool-key="${esc(tool.key || tool.id)}">
      <details class="tools-catalog-details">
        <summary>
          <span class="tools-catalog-name"><strong>${esc(tool.label)}</strong>${importOnly}</span>
          <span class="tools-catalog-short">${esc(tool.description)}</span>
          <span class="view-cell">${esc(place)}</span>
          <span class="view-cell">${esc(tool.description)}</span>
        </summary>
        <div class="tools-catalog-full">
          <h4>How it works</h4>
          ${listMarkup(tool.how, 'how')}
          <h4>How to use it</h4>
          ${listMarkup(tool.use, 'use')}
          <p class="small-muted">${esc(tool.note)} <a href="${esc(tool.href)}">Full guide on Modules</a></p>
        </div>
      </details>
    </li>`;
}

export const TOOLS_GROUPS = [
  { id: 'common', label: 'Common Tools' },
  { id: 'practice', label: 'Quiz & Practice Tools' },
  { id: 'specialised', label: 'Specialised Tools' },
];

export function toolsCatalogGroup(hash = '') {
  const group = String(hash).replace(/^#\/tools\/?/, '');
  return TOOLS_GROUPS.some((item) => item.id === group) ? group : 'common';
}

function moduleSummary(module, tools) {
  if (!module.tools.length) return 'No specialised tools';
  const count = tools.length;
  return `${count} specialised tool${count === 1 ? '' : 's'}`;
}

function moduleMarkup(module, tools, open = false) {
  const summary = moduleSummary(module, tools);
  const body = module.tools.length
    ? `${viewTableHead(['Tool', 'Discipline', 'Description'])}<ul class="tools-catalog-list">${tools.map(toolMarkup).join('')}</ul>`
    : '<p class="small-muted">This discipline has no specialised tools. It uses Common Tools and Quiz &amp; Practice Tools.</p>';
  return `<section class="tools-catalog-discipline" data-discipline="${esc(module.id)}">
      <details class="tools-catalog-module"${open ? ' open' : ''}>
        <summary>
          <span class="tools-catalog-name"><strong>${esc(module.name)}</strong></span>
          <span class="tools-catalog-short">${esc(summary)}</span>
          <span class="view-cell">${esc(summary)}</span>
          <span class="view-cell">${esc(summary)}</span>
        </summary>
        <div class="tools-catalog-module-body">
          <p class="small-muted"><a href="${esc(module.href)}">Full guide on Modules</a></p>
          ${body}
        </div>
      </details>
    </section>`;
}

function orderedModules(catalog, browse = {}) {
  const modules = [...catalog.specialised];
  const byName = (a, b) => naturalCompare(a.name, b.name);
  if (browse.sort === 'name-asc') modules.sort(byName);
  else if (browse.sort === 'name-desc') modules.sort((a, b) => byName(b, a));
  return modules;
}

function toolsSearchActive(browse = {}) {
  return Boolean(String(browse.search || '').trim()) || Boolean(browse.filter && browse.filter !== 'all');
}

function specialisedRows(catalog, shown, narrowed, browse) {
  const visible = shown.filter((tool) => tool.group === 'specialised');
  return orderedModules(catalog, browse).flatMap((module) => {
    const tools = visible.filter((tool) => tool.discipline === module.id);
    if (!tools.length && (narrowed || module.tools.length)) return [];
    return [{ module, tools }];
  });
}

function groupPanel(catalog, group, shown, narrowed = false, browse = {}) {
  const visible = shown.filter((tool) => tool.group === group);
  if (group === 'common' || group === 'practice') {
    return `<p class="small-muted">The same in every discipline.</p>
      ${viewTableHead(['Tool', 'Group', 'Description'])}
      <ul class="tools-catalog-list">${visible.map(toolMarkup).join('')}</ul>`;
  }
  const rows = specialisedRows(catalog, shown, narrowed, browse);
  const matching = rows.filter((row) => row.tools.length);
  // A search or filter opens the matching module only when one module holds the results.
  const openId = toolsSearchActive(browse) && matching.length === 1 ? matching[0].module.id : '';
  return `<p class="small-muted">Expand a module to see its specialised tools.</p>
    ${viewTableHead(['Module', 'Tools', 'Description'])}
    <div class="tools-catalog-modules">${rows.map(({ module, tools }) => moduleMarkup(module, tools, module.id === openId)).join('')}</div>`;
}

function overviewFacts(rows) {
  const shown = rows.filter(([, value]) => value !== '' && value != null);
  return shown.length ? `<dl class="side-facts">${shown.map(([name, value]) => `<div><dt>${esc(name)}</dt><dd>${esc(String(value))}</dd></div>`).join('')}</dl>` : '';
}

function overviewList(items) {
  return items.length ? `<ul class="tools-catalog-side-list">${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : '';
}

function showingText(shown, total, noun, nouns) {
  if (total == null || shown === total) return '';
  return `Showing ${shown} of ${total} ${total === 1 ? noun : nouns}.`;
}

// Side-panel overview for the Tools page. Counts follow the tab, modules, and tools actually shown.
export function toolsCatalogOverview({
  group = 'common',
  groupLabel = 'Tools',
  empty = false,
  search = '',
  filter = 'all',
  tools = [],
  modules = [],
  totalTools = null,
  totalModules = null,
} = {}) {
  if (empty) {
    return `<h2>No matching tools</h2>${overviewFacts([['Shown', '0']])}<p class="side-hint">Try another name, description, or filter.</p>`;
  }
  const searching = Boolean(String(search).trim()) || (filter && filter !== 'all');
  if (group === 'specialised') {
    const openModules = modules.filter((module) => module.open);
    const openModule = openModules.length === 1 ? openModules[0] : null;
    if (openModule) {
      const names = openModule.tools.map((tool) => tool.label);
      const importOnly = openModule.tools.filter((tool) => tool.importOnly).length;
      return `<h2>${esc(openModule.name)}</h2>
        ${openModule.tools.length ? `<p class="small-muted">Tools shown for ${esc(openModule.name)}.</p>` : '<p>This discipline has no specialised tools. It uses Common Tools and Quiz &amp; Practice Tools.</p>'}
        ${overviewFacts([['Tools shown', String(openModule.tools.length)], ['Import only', importOnly ? String(importOnly) : ''], ['Modules shown', modules.length > 1 ? String(modules.length) : '']])}
        ${overviewList(names)}
        <p class="side-hint">${openModule.tools.length ? 'Expand a tool to preview how it works and how to use it.' : 'Expand another module to see its specialised tools.'}</p>`;
    }
    const toolCount = modules.reduce((sum, module) => sum + module.tools.length, 0);
    const openCount = openModules.length;
    return `<h2>${esc(groupLabel)}</h2>
      ${searching ? `<p class="small-muted">${esc(showingText(modules.length, totalModules, 'module', 'modules') || `${modules.length} module${modules.length === 1 ? '' : 's'} shown.`)}</p>` : ''}
      ${overviewFacts([['Modules', String(modules.length)], ['Specialised tools', String(toolCount)], ['Open modules', openCount > 1 ? String(openCount) : '']])}
      ${overviewList(modules.map((module) => module.name))}
      <p class="side-hint">${openCount > 1 ? 'Expand a tool to preview how it works and how to use it.' : 'Expand a module to see its specialised tools.'}</p>`;
  }
  const importOnly = tools.filter((tool) => tool.importOnly).length;
  return `<h2>${esc(groupLabel)}</h2>
    ${searching ? `<p class="small-muted">${esc(showingText(tools.length, totalTools, 'tool', 'tools') || `${tools.length} tool${tools.length === 1 ? '' : 's'} shown.`)}</p>` : '<p class="small-muted">The same in every discipline.</p>'}
    ${overviewFacts([['Tools shown', String(tools.length)], ['Import only', importOnly ? String(importOnly) : '']])}
    ${overviewList(tools.map((tool) => tool.label))}
    <p class="side-hint">Expand a tool to preview how it works and how to use it.</p>`;
}

export function toolsCatalogResults(catalog = toolsCatalog(), group = 'common', browse = {}) {
  const tools = catalogTools(catalog);
  const narrowed = toolsSearchActive(browse);
  const allShown = browseTools(tools, { ...browse, group: narrowed ? '' : group });
  let active = TOOLS_GROUPS.some((item) => item.id === group) ? group : 'common';
  if (narrowed && !allShown.some((tool) => tool.group === active) && allShown.length) active = allShown[0].group;
  const shown = allShown.filter((tool) => tool.group === active);
  if (!shown.length && !(active === 'specialised' && !narrowed)) {
    return {
      group: active,
      html: `<div class="empty-state compact-empty"><h2>No matching tools</h2><p>Try another name, description, or filter.</p><button type="button" class="button button-secondary" data-clear-tools>Clear search and filters</button></div>`,
      shown,
    };
  }
  const panels = TOOLS_GROUPS.map((item) => `<section class="tools-catalog-section" data-group="${item.id}" id="tools-panel-${item.id}" role="tabpanel" aria-labelledby="tools-tab-${item.id}"${item.id === active ? '' : ' hidden'}>
      <h2>${esc(item.label)}</h2>
      ${groupPanel(catalog, item.id, item.id === active ? shown : browseTools(tools, { ...browse, group: item.id }), narrowed, browse)}
    </section>`).join('');
  return { group: active, html: panels, shown };
}

export function toolsCatalogMarkup(catalog = toolsCatalog(), group = 'common', browse = {}) {
  const active = TOOLS_GROUPS.some((item) => item.id === group) ? group : 'common';
  const tabs = TOOLS_GROUPS.map((item) => `<button type="button" class="challenge-tab${item.id === active ? ' is-active' : ''}" role="tab" id="tools-tab-${item.id}" aria-controls="tools-panel-${item.id}" aria-selected="${item.id === active}" data-tools-tab="${item.id}">${esc(item.label)}</button>`).join('');
  const results = toolsCatalogResults(catalog, active, browse);
  return `<section class="home-page tools-catalog-page">
    <div class="page-sticky">
      <div class="page-heading-row"><h1>Tools</h1>
        <div class="tools-catalog-controls" role="search" aria-label="Find tools">
          <input type="search" id="tools-search" placeholder="Search tools…" aria-label="Search tools" value="${esc(browse.search || '')}">
          <select id="tools-filter" aria-label="Filter tools" title="Filter">${TOOL_FILTERS.map(([id, label]) => `<option value="${id}" ${(browse.filter || 'all') === id ? 'selected' : ''}>${label}</option>`).join('')}</select>
          <select id="tools-sort" aria-label="Sort tools" title="Sort">${TOOL_SORTS.map(([id, label]) => `<option value="${id}" ${(browse.sort || 'default') === id ? 'selected' : ''}>${label}</option>`).join('')}</select>
          ${viewSwitcher('tools')}
        </div>
      </div>
      <div class="challenge-tabs tools-catalog-tabs" role="tablist" aria-label="Tool groups">${tabs}</div>
    </div>
    <p class="page-lede">These are the tool types available now. Add or import them inside a challenge. Each tool shows a short description. Expand a tool for how it works and how to use it. Specialised Tools start as a list of modules. Expand a module to see that module's tools. Search or filter to reach one tool. Open one group at a time. The Modules pages hold the discipline guides.</p>
    <div class="tools-catalog-results">${results.html}</div>
  </section>`;
}
