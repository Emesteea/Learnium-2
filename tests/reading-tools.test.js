import test from 'node:test';
import assert from 'node:assert/strict';
import {
  combinedLessonHtml,
  headingPrefixes,
  lessonPages,
  lessonToc,
  pageNumberingOf,
  pageTitlePrefix,
  readingPlainText,
} from '../src/core/syllabus/reading.js';
import { prepareChallengeImport } from '../src/core/module-guide/import.js';
import { generalGuide } from '../src/modules/general-learning/guide.js';

test('existing notes and single-page lessons keep their content', () => {
  const note = { type: 'note', title: 'Reminder', content: '<p>Keep this text.</p>' };
  const lesson = { type: 'lesson', title: 'Old lesson', content: '<h2>Main idea</h2><p>Same page.</p>' };
  assert.deepEqual(lessonPages(note), [{ title: 'Reminder', content: '<p>Keep this text.</p>' }]);
  assert.equal(lessonPages(lesson).length, 1);
  assert.equal(lessonPages(lesson)[0].content, lesson.content);
  assert.equal(readingPlainText(note), 'Keep this text.');
  assert.match(readingPlainText(lesson), /Main idea/);
});

test('a multi-page lesson keeps pages inside one entry and builds a table of contents', () => {
  const lesson = {
    type: 'lesson',
    title: 'Two pages',
    headingNumbering: '1.1',
    pages: [
      { title: 'Start', content: '<h2>Main idea</h2><p>One.</p><h3>Detail</h3><p>Two.</p>' },
      { title: 'Example', content: '<h2>Worked example</h2><p>Three.</p>' },
    ],
  };
  const pages = lessonPages(lesson);
  assert.equal(pages.length, 2);
  assert.equal(combinedLessonHtml(pages).includes('Worked example'), true);
  assert.deepEqual(headingPrefixes(pages, '1.1'), [['1', '1.1'], ['2']]);
  assert.deepEqual(headingPrefixes(pages, 'A'), [['A', ''], ['B']]);
  assert.deepEqual(headingPrefixes(pages, '1'), [['1', ''], ['2']]);
  const toc = lessonToc(lesson);
  assert.equal(toc[0].title, 'Start');
  assert.equal(toc[0].prefix, '1');
  assert.equal(toc[1].prefix, '2');
  assert.equal(toc[1].headings[0].text, 'Worked example');
  assert.equal(toc[0].headings[0].prefix, '1');
  assert.equal(toc[0].headings[1].prefix, '1.1');
  assert.equal(toc[1].headings[0].prefix, '2');
  assert.equal(lessonToc({ ...lesson, headingNumbering: 'none' })[0].headings[0].prefix, '');
  assert.equal(lessonToc({ ...lesson, headingNumbering: 'none' })[0].prefix, '1');
  assert.equal(pageNumberingOf(undefined), '1');
  assert.equal(pageTitlePrefix(0, 'A'), 'A');
  assert.equal(lessonToc({ ...lesson, pageNumbering: 'none' })[0].prefix, '');
});

test('imported multi-page lessons keep pages and combined content', () => {
  const module = { id: 'general-learning', name: 'General', guide: generalGuide };
  const { data } = prepareChallengeImport({
    format: 'chess-notebook-backup',
    formatVersion: 1,
    data: {
      challenges: [{ id: 'c', moduleId: 'general-learning', title: 'Test' }],
      entries: [
        { id: 1, type: 'item', title: 'Unit' },
        {
          id: 2,
          parentId: 1,
          type: 'lesson',
          title: 'Paged',
          headingNumbering: '1',
          pageNumbering: 'A',
          pages: [
            { title: 'One', content: '<h2>First</h2><p>Keep going.</p>' },
            { title: 'Two', content: '<h2>Second</h2><pre><code>note</code></pre>' },
          ],
        },
        { id: 3, parentId: 1, type: 'note', title: 'Old note', content: '<p>Unchanged reminder.</p>' },
      ],
    },
  }, module);
  const lesson = data.entries.find((entry) => entry.type === 'lesson');
  const note = data.entries.find((entry) => entry.type === 'note');
  assert.equal(lesson.pages.length, 2);
  assert.equal(lesson.headingNumbering, '1');
  assert.equal(lesson.pageNumbering, 'A');
  assert.match(lesson.content, /First/);
  assert.match(lesson.content, /Second/);
  assert.equal(note.content.includes('Unchanged reminder.'), true);
  assert.equal(note.pages, undefined);
});

test('imported notes and lessons keep tables, colour, and column markup', () => {
  const module = { id: 'general-learning', name: 'General', guide: generalGuide };
  const { data } = prepareChallengeImport({
    format: 'chess-notebook-backup',
    formatVersion: 1,
    data: {
      challenges: [{ id: 'c', moduleId: 'general-learning', title: 'Test' }],
      entries: [
        {
          id: 1,
          type: 'note',
          title: 'Table note',
          content: '<p data-align="center">Summary</p><table><tr><th>Term</th><th>Meaning</th></tr><tr><td>Pace</td><td>Speed</td></tr></table><p><span data-colour="navy" data-font="serif">Keep this.</span></p><div class="rich-columns" data-columns="2"><p>Left</p><p>Right</p></div>',
        },
        {
          id: 2,
          type: 'lesson',
          title: 'Image lesson',
          content: '<p>See the figure.</p><img src="data:image/png;base64,aaa" alt="figure" data-width="50" data-align="left">',
        },
      ],
    },
  }, module);
  const note = data.entries.find((entry) => entry.type === 'note');
  const lesson = data.entries.find((entry) => entry.type === 'lesson');
  assert.match(note.content, /<table/);
  assert.match(note.content, /data-colour="navy"/);
  assert.match(note.content, /rich-columns/);
  assert.match(note.content, /data-align="center"/);
  assert.match(lesson.content, /data-width="50"/);
  assert.match(lesson.content, /data-align="left"/);
});
