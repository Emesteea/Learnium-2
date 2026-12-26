import { emptyData } from './storage.js';
import { files, stamp, uid } from '../utils/index.js';

const text = (content, title = '') => ({ id: uid(), type: 'text', title, content });
const code = (title, list) => ({ id: uid(), type: 'code', title, files: list });
const link = (title, url) => ({ id: uid(), type: 'link', title, url });

export function starterData() {
  const data = emptyData();
  const roadmap = [
    ['html', 'HTML', 'HTML', 'Structure web pages with meaningful elements.'],
    ['css', 'CSS and Responsive Design', 'CSS', 'Style pages and create layouts that adapt to different screens.'],
    ['js', 'JavaScript Fundamentals', 'JavaScript', 'Store values, make decisions, repeat actions, and write functions.'],
    ['advanced-js', 'Advanced JavaScript', 'JavaScript', 'Explore arrays, objects, scope, and modules.'],
    ['dom', 'DOM Manipulation and Events', 'JavaScript', 'Change web pages in response to user actions.'],
    ['api', 'APIs and Asynchronous JavaScript', 'JavaScript', 'Work with promises, asynchronous functions, and web APIs.'],
    ['git', 'Git and GitHub', 'Git', 'Track changes and collaborate on code.'],
    ['node', 'Node.js', 'Node.js', 'Run JavaScript outside the browser in a local development environment.'],
    ['express', 'Express.js', 'Express.js', 'Build web servers and HTTP APIs.'],
    ['db', 'Databases and Data Management', 'SQL', 'Store, query, and organise application data.'],
    ['auth', 'Authentication and Security', 'Security', 'Protect users, accounts, and application data.'],
    ['frameworks', 'Frontend Frameworks', 'Frontend frameworks', 'Build larger interfaces with reusable components.'],
    ['deploy', 'Deployment and Hosting', 'Deployment', 'Publish and maintain websites and applications.'],
    ['fullstack', 'Practical Full-Stack Projects', 'Full-stack', 'Combine frontend, backend, and data storage in an application.'],
  ];
  const ids = {};
  for (const [key, title, technology, description] of roadmap) {
    const topic = stamp({ title, technology, description, parentId: '', pathway: 'Full-stack web development', competency: { status: 'auto', note: '' } });
    ids[key] = topic.id;
    data.topics.push(topic);
  }
  const flex = stamp({
    title: 'Flexbox', technology: 'CSS', description: 'Arrange items in rows and columns.',
    parentId: ids.css, pathway: 'Full-stack web development', competency: { status: 'auto', note: '' },
  });
  data.topics.splice(2, 0, flex);
  ids.flex = flex.id;

  function lesson(topic, title, blocks, prediction = '') {
    const item = stamp({ title, topicId: ids[topic], blocks, prediction, notes: '', completed: false });
    data.lessons.push(item);
    return item;
  }
  function exercise(topic, related, title, instructions, starter, solution, tests, hints, kind = 'coding', difficulty = 'beginner') {
    data.exercises.push(stamp({
      title, topicId: ids[topic], lessonId: related.id, instructions,
      files: starter, solution, tests, hints, kind, difficulty, completed: false,
      workspaceId: '', usedHints: 0, usedSolution: false,
    }));
  }

  const html = lesson('html', 'Your first web page', [
    text('HTML describes the structure of a web page. Use headings for titles, paragraphs for text, and lists for groups of related items. Most elements have an opening tag and a closing tag, such as <p>Hello</p>.'),
    code('A personal introduction', files('index.html', '<main>\n  <h1>Hello, web!</h1>\n  <p>I am learning to build web pages.</p>\n  <ul>\n    <li>HTML</li>\n    <li>CSS</li>\n    <li>JavaScript</li>\n  </ul>\n</main>\n')),
    link('MDN: HTML basics', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content'),
  ]);
  exercise('html', html, 'Create a reading list',
    'Create an <h1> heading with the text "My reading list" and an unordered list containing at least three <li> items.',
    files('index.html', '<main>\n  <h1>Untitled</h1>\n</main>\n'),
    files('index.html', '<main>\n  <h1>My reading list</h1>\n  <ul>\n    <li>HTML</li>\n    <li>CSS</li>\n    <li>JavaScript</li>\n  </ul>\n</main>\n'),
    [
      { type: 'dom', selector: 'h1', check: 'text', expected: 'My reading list', label: 'The heading is "My reading list"' },
      { type: 'dom', selector: 'ul > li', check: 'count', expected: '3', label: 'The list contains three items' },
    ],
    ['Change the text between <h1> and </h1>.', 'Place three <li> elements inside a <ul> element.']);

  const flexFiles = files(
    'index.html', '<div class="cards">\n  <div class="card">HTML</div>\n  <div class="card">CSS</div>\n  <div class="card">JavaScript</div>\n</div>\n',
    'style.css', 'body {\n  font-family: Arial, sans-serif;\n  padding: 24px;\n}\n\n.cards {\n  display: flex;\n  justify-content: center;\n  align-items: center;\n  gap: 12px;\n  min-height: 180px;\n  background: #eef3fb;\n}\n\n.card {\n  padding: 20px;\n  border-radius: 10px;\n  background: #1d3558;\n  color: white;\n}\n',
  );
  const flexLesson = lesson('flex', 'Arrange elements with Flexbox', [
    text('Flexbox lays out the children of a container. Set display: flex on the parent. justify-content distributes items along the main axis, align-items aligns them across the other axis, and gap adds space between them.'),
    code('Centre three cards', flexFiles),
    text('Try changing justify-content to space-between or flex-start. Change flex-direction to column to stack the cards. Add flex-wrap: wrap to allow items to move onto another line on smaller screens.', 'Experiment'),
    link('MDN: Flexbox', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Flexbox'),
  ], 'What happens to the cards if you change flex-direction to column?');

  exercise('flex', flexLesson, 'Spread out a navigation bar',
    'Use Flexbox on .navbar to place its items in a row, with space between the first and last items. Centre the items vertically.',
    files(
      'index.html', '<nav class="navbar">\n  <strong>My site</strong>\n  <a href="#">About</a>\n  <a href="#">Contact</a>\n</nav>\n',
      'style.css', '.navbar {\n  padding: 16px;\n  background: #eef3fb;\n}\n',
    ),
    files(
      'index.html', '<nav class="navbar">\n  <strong>My site</strong>\n  <a href="#">About</a>\n  <a href="#">Contact</a>\n</nav>\n',
      'style.css', '.navbar {\n  padding: 16px;\n  background: #eef3fb;\n  display: flex;\n  justify-content: space-between;\n  align-items: center;\n}\n',
    ),
    [
      { type: 'style', selector: '.navbar', property: 'display', expected: 'flex', label: 'Navigation uses Flexbox' },
      { type: 'style', selector: '.navbar', property: 'justify-content', expected: 'space-between', label: 'Items are spread across the row' },
      { type: 'style', selector: '.navbar', property: 'align-items', expected: 'center', label: 'Items are vertically centred' },
    ],
    ['Add display: flex to .navbar.', 'Use justify-content: space-between and align-items: center.']);

  lesson('css', 'Responsive design with media queries', [
    text('A media query applies CSS only when a condition is met. Start with a layout for small screens, then add rules for wider screens. Use the preview size controls in Studio to compare the results.'),
    code('A responsive gallery', files(
      'index.html', '<div class="gallery">\n  <article>One</article>\n  <article>Two</article>\n  <article>Three</article>\n</div>',
      'style.css', 'body { font-family: Arial, sans-serif; }\n.gallery {\n  display: grid;\n  grid-template-columns: 1fr;\n  gap: 12px;\n}\narticle {\n  padding: 28px;\n  background: #e8f0fc;\n  border-radius: 8px;\n}\n\n@media (min-width: 600px) {\n  .gallery {\n    grid-template-columns: repeat(3, 1fr);\n  }\n}\n',
    )),
  ]);

  const jsLesson = lesson('js', 'Variables and functions', [
    text('Use const for a value that will not be reassigned and let for a value that changes. A function groups reusable instructions. It can receive parameters and return a result with return. console.log() displays a value in the console.'),
    code('Calculate a total', files('script.js', 'function total(price, quantity) {\n  return price * quantity;\n}\n\nconst result = total(12, 3);\nconsole.log(result);\n')),
    text('Studio can provide input values without changing your function. Open Inputs in Studio and enter a JSON object such as {"name": "Sam"}. Your code can read inputs.name.'),
    link('MDN: Functions', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Functions'),
  ], 'What will console.log(result) display?');

  exercise('js', jsLesson, 'Convert Celsius to Fahrenheit',
    'Write a function named toFahrenheit that receives a temperature in Celsius and returns the temperature in Fahrenheit. Use the formula (celsius × 9 / 5) + 32.',
    files('script.js', 'function toFahrenheit(celsius) {\n  // Return the converted temperature\n}\n\nconsole.log(toFahrenheit(20));\n'),
    files('script.js', 'function toFahrenheit(celsius) {\n  return (celsius * 9 / 5) + 32;\n}\n\nconsole.log(toFahrenheit(20));\n'),
    [
      { type: 'function', functionName: 'toFahrenheit', args: '[0]', expected: '32', label: '0°C is 32°F' },
      { type: 'function', functionName: 'toFahrenheit', args: '[100]', expected: '212', label: '100°C is 212°F' },
      { type: 'function', functionName: 'toFahrenheit', args: '[-40]', expected: '-40', label: '-40°C is -40°F' },
    ],
    ['Use return to send the calculated value back.', 'return (celsius * 9 / 5) + 32;']);

  exercise('js', jsLesson, 'Print a countdown',
    'Use a loop to print 3, 2, 1, and then "Go!", each on its own console line.',
    files('script.js', '// Print 3, 2, 1, Go!\n'),
    files('script.js', 'for (let count = 3; count >= 1; count--) {\n  console.log(count);\n}\nconsole.log("Go!");\n'),
    [{ type: 'console', check: 'equals', expected: '3\n2\n1\nGo!', label: 'Prints the countdown' }],
    ['Start a for loop with let count = 3.', 'Decrease count on each repetition and print "Go!" after the loop.']);

  const advanced = lesson('advanced-js', 'Transform arrays with map and filter', [
    text('map() creates a new array by transforming every item. filter() creates a new array containing only the items that match a condition. Both methods leave the original array unchanged.'),
    code('Select and double even numbers', files('script.js', 'const numbers = [1, 2, 3, 4, 5, 6];\nconst even = numbers.filter((number) => number % 2 === 0);\nconst doubled = even.map((number) => number * 2);\n\nconsole.log(doubled);\n')),
  ]);
  exercise('advanced-js', advanced, 'Fix the total price',
    'The function below should return the sum of all prices. Find and fix the bug.',
    files('script.js', 'function sumPrices(prices) {\n  let sum = 0;\n  for (let i = 1; i < prices.length; i++) {\n    sum += prices[i];\n  }\n  return sum;\n}\n\nconsole.log(sumPrices([5, 10, 15]));\n'),
    files('script.js', 'function sumPrices(prices) {\n  let sum = 0;\n  for (let i = 0; i < prices.length; i++) {\n    sum += prices[i];\n  }\n  return sum;\n}\n\nconsole.log(sumPrices([5, 10, 15]));\n'),
    [
      { type: 'function', functionName: 'sumPrices', args: '[[5, 10, 15]]', expected: '30', label: 'Adds every price' },
      { type: 'function', functionName: 'sumPrices', args: '[[]]', expected: '0', label: 'Returns zero for an empty array' },
      { type: 'function', functionName: 'sumPrices', args: '[[7]]', expected: '7', label: 'Handles a single price' },
    ],
    ['Array indexes start at 0.', 'Check the initial value of i in the loop.'],
    'debugging', 'intermediate');

  const counterHtml = '<button id="counter">Count: 0</button>';
  const domLesson = lesson('dom', 'Respond to clicks', [
    text('The Document Object Model (DOM) represents a web page as objects. document.querySelector() finds an element. addEventListener() runs a function when an event occurs.'),
    code('A click counter', files(
      'index.html', counterHtml,
      'style.css', 'body { font-family: Arial, sans-serif; padding: 24px; }\nbutton { padding: 12px 20px; font-size: 18px; cursor: pointer; }',
      'script.js', 'const button = document.querySelector("#counter");\nlet count = 0;\n\nbutton.addEventListener("click", () => {\n  count++;\n  button.textContent = `Count: ${count}`;\n});\n',
    )),
    link('MDN: Events', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Events'),
  ]);
  exercise('dom', domLesson, 'Change a greeting',
    'When the user clicks the button with id "greet", change the text of the element with id "message" to "Hello, learner!".',
    files('index.html', '<p id="message">Welcome</p>\n<button id="greet">Say hello</button>', 'script.js', '// Add a click event listener\n'),
    files('index.html', '<p id="message">Welcome</p>\n<button id="greet">Say hello</button>', 'script.js', 'document.querySelector("#greet").addEventListener("click", () => {\n  document.querySelector("#message").textContent = "Hello, learner!";\n});\n'),
    [{ type: 'dom', selector: '#message', check: 'text', expected: 'Hello, learner!', click: '#greet', label: 'Clicking the button changes the greeting' }],
    ['Select the button with document.querySelector("#greet").', 'Inside the click listener, update the message element’s textContent.']);

  lesson('api', 'Work with JSON and promises', [
    text('JSON is a text format for storing and exchanging data. JSON.parse() converts JSON text into a JavaScript value, and JSON.stringify() converts a value into JSON text. An async function can use await to wait for a promise.'),
    code('Read JSON asynchronously', files('script.js', 'async function loadLearner() {\n  const response = \'{"name":"Sam","topic":"CSS"}\';\n  const learner = JSON.parse(response);\n  return learner;\n}\n\nloadLearner().then((learner) => {\n  console.log(learner.name);\n  console.log(learner.topic);\n});\n')),
    text('To request data from a real API, use fetch() inside Studio and enable external network access for that workspace. The API must allow requests from your browser through Cross-Origin Resource Sharing (CORS).'),
  ]);

  lesson('git', 'Track a project with Git', [
    text('Git records changes to files on your computer. GitHub hosts Git repositories so you can share and collaborate. Run these commands in a terminal on your computer, inside your project folder.'),
    code('Create a first commit', files('commands.txt', 'git init\ngit status\ngit add .\ngit commit -m "Create first web page"\n')),
    text('Create an external project in the Projects section of Learn to record your repository and deployment links.'),
    link('GitHub: About Git', 'https://docs.github.com/en/get-started/using-git/about-git'),
  ]);

  lesson('node', 'Run JavaScript with Node.js', [
    text('Node.js runs JavaScript outside the browser. Install Node.js on your computer, save the following code as server.js, and run node server.js. Then open http://localhost:3000. This server runs in your local environment; track the work as an external project in Learnium.'),
    code('A small Node.js server', files('server.txt', 'import http from "node:http";\n\nconst server = http.createServer((request, response) => {\n  response.end("Hello from Node.js");\n});\n\nserver.listen(3000);\n')),
    text('Use the .mjs extension, or set "type": "module" in package.json, to run this example with ES module syntax.'),
    link('Node.js documentation', 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs'),
  ]);

  data.library.push(
    stamp({
      type: 'snippet', title: 'Centre items with Flexbox', language: 'css',
      description: 'A reusable layout for centring elements horizontally and vertically.',
      files: JSON.parse(JSON.stringify(flexFiles)), expectedOutput: 'Three cards centred in a row.',
      explanation: 'The parent container controls the layout of its children.',
      tags: ['layout', 'flexbox'], category: 'CSS', topicId: ids.flex,
      links: [`lessons:${flexLesson.id}`], theme: 'dark',
    }),
    stamp({
      type: 'glossary', title: 'DOM', language: 'javascript',
      description: 'Document Object Model: the browser’s representation of a web page, which JavaScript can read and change.',
      tags: ['browser'], category: '', topicId: ids.dom, links: [],
    }),
    stamp({
      type: 'bookmark', title: 'MDN Web Docs', language: '',
      description: 'Reference documentation for HTML, CSS, and JavaScript.',
      url: 'https://developer.mozilla.org/', tags: ['reference'], category: '', topicId: '', links: [],
    }),
  );

  return data;
}
