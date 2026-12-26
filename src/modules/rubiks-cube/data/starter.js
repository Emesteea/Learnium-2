import { buildCube, buildDemonstrations, paragraphs } from "./model.js";

export function starterEntries(api) {
  const entries = [];
  const orders = new Map();

  function add(type, parent, title, fields = {}) {
    const parentId = parent?.id || null;
    const order = orders.get(parentId) || 0;
    orders.set(parentId, order + 1);
    const entry = api.makeEntry(type, parentId, {
      title,
      ...fields,
      sortOrder: order,
      originalOrder: order,
    });
    entries.push(entry);
    return entry;
  }
  const item = (parent, title, description) =>
    add("item", parent, title, { description });
  const lesson = (parent, title, content, demos = []) =>
    add("lesson", parent, title, {
      content: paragraphs(content),
      ...(demos.length
        ? {
            cube: { puzzle: "3x3", demonstrations: buildDemonstrations(demos) },
          }
        : {}),
    });
  const tool = (type, parent, title, instructions, cube) =>
    add(type, parent, title, { instructions, cube: buildCube(type, cube) });

  const basics = item(
    null,
    "Getting to know the cube",
    "Learn the parts of a 3×3 cube and how to read moves.",
  );
  lesson(
    basics,
    "Cube pieces and notation",
    "A 3×3 cube has corner pieces, edge pieces, and centre pieces. Each centre shows the colour of its face.\n\nHold the cube with white on top and green facing you. Each move is named after the face you turn. Look directly at that face: a letter means a clockwise turn, an apostrophe means a counter-clockwise turn, and 2 means a half turn.\n\nUse Next to watch each move, or turn the cube yourself.",
    [{ title: "Meet the six faces", moves: "R U F L D B" }],
  );
  tool(
    "interactive-cube",
    basics,
    "Explore the cube",
    "Try turning the faces. Use Undo to go back, or Scramble to mix the cube.",
    {},
  );
  tool(
    "cube-exercise",
    basics,
    "Undo a single turn",
    "Look at the cube and return it to a solved position with one move.",
    {
      mode: "moves",
      setup: "R",
      moves: "R'",
      hint: "The right face was turned clockwise. Turn it back with R'.",
    },
  );

  const moves = item(
    null,
    "Learning your first algorithms",
    "Practise short sequences and understand how inverse moves undo them.",
  );
  lesson(
    moves,
    "A sequence and its inverse",
    "An algorithm is a sequence of moves. To undo an algorithm, reverse the order of its moves and reverse each move.\n\nFor example, the inverse of R U R' U' is U R U' R'. Repeating R U R' U' six times also returns a solved cube to its starting position.",
    [{ title: "Repeat and reverse", moves: "R U R' U' U R U' R'" }],
  );
  tool(
    "cube-algorithm",
    moves,
    "Right-hand sequence",
    "A common sequence used in many solving methods. Watch the demonstration, then try it on your own cube.",
    {
      moves: "R U R' U'",
      method: "Beginner",
      stage: "Basics",
    },
  );
  tool(
    "cube-exercise",
    moves,
    "Practise the right-hand sequence",
    "Turn the cube to solve this position. Use the hint if you need help.",
    {
      mode: "moves",
      moves: "R U R' U'",
      hint: "Start by turning the right face clockwise: R.",
    },
  );

  const last = item(
    null,
    "Introduction to the last layer",
    "Explore a few patterns that appear near the end of a solve.",
  );
  tool(
    "cube-algorithm",
    last,
    "Sune",
    "Sune changes the orientation of the top corners. Hold yellow on top when using it during a solve.",
    {
      moves: "R U R' U R U2 R'",
      method: "CFOP",
      stage: "OLL",
    },
  );
  tool(
    "cube-algorithm",
    last,
    "T permutation",
    "This algorithm swaps two pairs of pieces on the top layer while preserving the first two layers.",
    {
      moves: "R U R' U' R' F R2 U' R' U' R U R' F'",
      method: "CFOP",
      stage: "PLL",
    },
  );
  tool(
    "cube-exercise",
    last,
    "Recognise the top layer",
    "Look at the top of the cube. Which description matches this position?",
    {
      mode: "recognition",
      setup: "R U R' U R U2 R'",
      moves: "R U R' U R U2 R'",
      question: "Is the top face a single colour?",
      answer: "No",
      options: ["Yes", "No"],
      hint: "Check the colours of all nine stickers on the top face.",
    },
  );

  const solving = item(
    null,
    "Timed solving",
    "Record solves with your physical cube and follow your progress.",
  );
  tool(
    "cube-timer",
    solving,
    "My 3×3 solves",
    "Apply the scramble to a solved physical cube, then start the timer.",
    {
      scrambleMode: "random",
      inspection: false,
    },
  );
  add("note", solving, "My solving observations", {
    content: paragraphs(
      "Write down anything you notice while solving, such as a step that feels difficult or a move you want to remember.",
    ),
  });
  return entries;
}
