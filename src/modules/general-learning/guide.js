export const generalGuide = {
  icon: '✦',
  summary: 'Organise any subject into lessons, notes, quizzes, flashcards, and exercises.',
  introduction: 'The General module is a flexible learning space for any subject. It uses the Common Tools and Quiz & Practice Tools that are shared across Learnium.',
  purpose: 'Use it for languages, history, science, exam preparation, or any other topic that does not need a specialised module.',
  steps: [
    'Create a challenge and choose General as its discipline.',
    'Use Add to create Items for the main topics. Items can contain other Items.',
    'Add Lessons and Notes inside each topic. A Note is one quick page. A Lesson can have several pages, headings, heading numbering, page numbering, and a table of contents. Page titles show numbering, and headings show their numbers when heading numbering is on. Previous and Next stay in the control bar of the lesson panel.',
    'Add Quizzes, Flashcards, and Exercises to practise what you learned.',
    'Upload files with Reference, or use Import to bring in content in bulk.',
    'Mark content complete as you work through it.',
  ],
  tips: [
    'Keep each lesson focused on one idea.',
    'Write a Note or Lesson with the edit mode options bar. After you save, use the reading mode options bar to highlight from the dropdown, add a comment, copy the page, or save and discard reading changes.',
    'Review flashcards over several days to remember them for longer.',
  ],
  exampleTitle: 'My learning challenge',
  exampleCategory: 'General',
  sources: 'official bodies, universities, peer-reviewed work, and established reference works',
  promptNotes: [
    'Write lessons that teach the subject directly: definitions, explanations, a worked example, and a short recap.',
    'Put each topic in its own nested Item, then place the lesson, notes, and practice for that topic inside it.',
  ],
  studyFlow: 'a lesson with a worked example, a short quiz, an exercise that applies the idea, then a note and flashcards to revise.',
  exampleFlow: [
    'lesson', 'note', 'quiz',
    { type: 'lesson', title: 'Remembering what you studied', content: '<h2>Review over several days</h2><p>You have learned how to study a topic once. To keep it, recall it again after a gap, and make each gap longer than the last.</p><h3>Example</h3><p>Review new vocabulary tomorrow, again in three days, and again in a week.</p>' },
    { type: 'quiz', title: 'Quick check: spaced review', instructions: 'Answer before moving on.', questions: [
      { kind: 'truefalse', prompt: 'Reviewing over several days helps you remember for longer.', answer: 'true', explanation: 'Recalling after a gap strengthens the memory more than rereading everything at once.' },
    ] },
    'exercise', 'flashcards',
  ],
  examples: {
    lesson: { title: 'How to study a new topic', content: '<h2>Start with the main idea</h2><p>A useful lesson names the idea, explains it in plain language, and shows one example. Then it says what to practise.</p><h3>Key points</h3><ul><li>Read the explanation once without taking notes.</li><li>Write the main idea in your own words.</li><li>Check your understanding with the practice that follows.</li></ul><h3>Example</h3><p>If the topic is photosynthesis, the lesson should explain that plants use light to make food, give one simple example, and then ask you to recall the steps.</p>' },
    note: { title: 'Study reminder', content: '<p>After each lesson, close the page and write the main idea from memory. Then open the lesson again and correct anything you missed.</p>' },
    quiz: {
      title: 'Study habits quiz',
      instructions: 'Answer from the lesson, then read the explanation.',
      questions: [
        { kind: 'mcq', prompt: 'What should a useful lesson include?', options: ['Only a list of terms', 'An explanation and an example', 'Only a quiz'], answer: 'An explanation and an example', explanation: 'The explanation teaches the idea, and the example shows how to use it.' },
        { kind: 'truefalse', prompt: 'Recalling the main idea from memory helps you see what you still need to review.', answer: 'true', explanation: 'Trying to recall first shows which parts you actually remember.' },
        { kind: 'typed', prompt: 'What should you write after reading a lesson?', answer: 'the main idea', accepted: ['main idea', 'the main idea in my own words'], caseSensitive: false, explanation: 'Putting the idea in your own words checks that you understood it.' },
      ],
    },
    flashcards: { title: 'Study terms', cards: [
      { prompt: 'Main idea', answer: 'The central point of a lesson, stated in one or two sentences.', explanation: 'If you can say the main idea, you are ready to practise the details.' },
      { prompt: 'Worked example', answer: 'A solved example that shows how to use the idea.', explanation: 'Compare your own attempt with the example after you try it.' },
    ] },
    exercise: { title: 'Explain the study method', instructions: 'Describe how you will study the next topic: what you will read, what you will write from memory, and how you will practise.', referenceAnswer: 'Read the lesson, write the main idea from memory, correct it against the lesson, then complete the quiz or flashcards.', criteria: ['Mentions reading or studying the lesson', 'Mentions recalling the idea', 'Mentions practice'], responseEnabled: true },
  },
  tools: [],
};
