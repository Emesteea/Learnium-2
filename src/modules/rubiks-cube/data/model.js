import {
  DEFAULT_PUZZLE,
  getPuzzle,
  importedPuzzle,
  puzzleId,
} from "../puzzles/index.js";
import { escapeHtml } from "../../../core/utils.js";

export const MODULE_ID = "rubiks-cube";

export const CUBE_TYPES = [
  {
    id: "interactive-cube",
    label: "Interactive Cube",
    plural: "Interactive Cubes",
    icon: "◈",
    category: "activity",
    specialised: true,
  },
  {
    id: "cube-algorithm",
    label: "Algorithm",
    plural: "Algorithms",
    icon: "↻",
    category: "content",
    specialised: true,
  },
  {
    id: "cube-exercise",
    label: "Cube Exercise",
    plural: "Cube Exercises",
    icon: "▶",
    category: "activity",
    specialised: true,
  },
  {
    id: "cube-timer",
    label: "Solve Timer",
    plural: "Solve Timers",
    icon: "◷",
    category: "activity",
    specialised: true,
  },
];

export const FAMILIARITY = [
  ["new", "Not started"],
  ["learning", "Learning"],
  ["learned", "Learned"],
  ["review", "Needs review"],
];

export const isCubeType = (type) => CUBE_TYPES.some((t) => t.id === type);
export const lines = (value) =>
  String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

export function paragraphs(text = "") {
  return String(text || "")
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${escapeHtml(part).replace(/\r?\n/g, "<br>")}</p>`)
    .join("");
}

const str = (value) => String(value ?? "").trim();

function choice(value, options, fallback, label) {
  const raw = str(value).toLowerCase();
  if (!raw) return fallback;
  for (const option of options) {
    const [id, name, ...aliases] = Array.isArray(option) ? option : [option];
    if (
      [id, name, ...aliases].some((v) => v && String(v).toLowerCase() === raw)
    )
      return id;
  }
  throw new Error(
    `${label} must be one of: ${options.map((o) => (Array.isArray(o) ? o[0] : o)).join(", ")}.`,
  );
}

function boolean(value, fallback = false) {
  if (typeof value === "boolean") return value;
  return (
    choice(
      value,
      [
        ["yes", "true", "1", "y"],
        ["no", "false", "0", "n"],
      ],
      fallback ? "yes" : "no",
      "Inspection",
    ) === "yes"
  );
}

const asList = (value) =>
  Array.isArray(value) ? value.map(str).filter(Boolean) : lines(value);

// Shared by the creation forms and Excel imports so both produce the same usable tools.
export function buildCube(type, input = {}, previous = null) {
  const puzzle = getPuzzle(input.puzzle || previous?.puzzle || DEFAULT_PUZZLE);
  const base = { puzzle: puzzle.id };
  const moves = (value, label, required = false) => {
    try {
      const result = puzzle.normalize(str(value));
      if (required && !result) throw new Error(`${label} is required.`);
      return result;
    } catch (error) {
      throw new Error(`${label}: ${error.message}`);
    }
  };

  if (type === "interactive-cube") {
    const setup = moves(input.setup, "Starting scramble");
    const sequence = moves(input.moves, "Demonstration moves");
    const cube = { ...base, setup, moves: sequence };
    if (
      previous?.current &&
      previous.setup === setup &&
      previous.moves === sequence
    )
      cube.current = previous.current;
    return cube;
  }

  if (type === "cube-algorithm") {
    const algorithm = moves(input.moves, "Algorithm", true);
    const alternatives = asList(input.alternatives).map((value, i) =>
      moves(value, `Alternative ${i + 1}`, true),
    );
    return {
      ...base,
      moves: algorithm,
      setup: moves(input.setup, "Starting scramble"),
      alternatives: [...new Set(alternatives)].filter(
        (value) => value !== algorithm,
      ),
      method: str(input.method),
      stage: str(input.stage),
      familiarity: choice(input.familiarity, FAMILIARITY, "new", "Familiarity"),
    };
  }

  if (type === "cube-exercise") {
    const mode = choice(
      input.mode,
      [
        ["moves", "Perform moves", "execution"],
        ["recognition", "Recognise a case", "recognize", "recognise"],
      ],
      "moves",
      "Exercise type",
    );
    const solution = moves(input.moves, "Solution", mode === "moves");
    let setup = moves(input.setup, "Starting scramble");
    if (!setup && solution) setup = puzzle.inverse(solution);
    const cube = {
      ...base,
      mode,
      setup,
      moves: solution,
      hint: str(input.hint),
    };
    if (mode === "recognition") {
      cube.question = str(input.question);
      cube.answer = str(input.answer);
      cube.options = [...new Set(asList(input.options))];
      if (!cube.question || !cube.answer)
        throw new Error(
          "A recognition exercise needs a question and a correct answer.",
        );
      if (cube.options.length) {
        if (!cube.options.includes(cube.answer))
          cube.options.unshift(cube.answer);
        if (cube.options.length < 2)
          throw new Error(
            "Add at least one other answer option, or leave answer options empty.",
          );
      }
    } else {
      const start = puzzle.apply(puzzle.solved(), setup);
      const target = puzzle.apply(start, solution);
      if (puzzle.same(start, target))
        throw new Error("The solution must change the starting position.");
    }
    return cube;
  }

  if (type === "cube-timer") {
    const scrambleMode = choice(
      input.scrambleMode,
      [
        ["random", "Random scramble"],
        ["fixed", "Fixed scramble"],
        ["none", "No scramble"],
      ],
      str(input.setup) ? "fixed" : "random",
      "Scramble type",
    );
    const setup =
      scrambleMode === "fixed"
        ? moves(input.setup, "Fixed scramble", true)
        : "";
    return {
      ...base,
      scrambleMode,
      setup,
      inspection: boolean(input.inspection),
      method: str(input.method),
    };
  }

  throw new Error("Unknown cube tool.");
}

export function algorithmSetup(cube, algorithm = cube.moves) {
  if (cube.setup) return cube.setup;
  return getPuzzle(cube.puzzle).inverse(algorithm);
}

export function demonstrations(cube) {
  return Array.isArray(cube?.demonstrations) ? cube.demonstrations : [];
}

export function buildDemonstrations(list, id = DEFAULT_PUZZLE) {
  const puzzle = getPuzzle(id);
  return list
    .map((item, index) => {
      const sequence = puzzle.normalize(str(item.moves));
      const setup = puzzle.normalize(str(item.setup));
      if (!sequence && !setup) return null;
      return {
        title: str(item.title) || `Cube demonstration ${index + 1}`,
        setup,
        moves: sequence,
      };
    })
    .filter(Boolean);
}

const baseHeaders = ["Title", "Parent Path", "Order"];
export const importHeaders = {
  "interactive-cube": [
    ...baseHeaders,
    "Instructions",
    "Starting Scramble",
    "Demonstration Moves",
  ],
  "cube-algorithm": [
    ...baseHeaders,
    "Algorithm",
    "Alternative Algorithms",
    "Starting Scramble",
    "Method",
    "Stage",
    "Explanation",
    "Familiarity",
  ],
  "cube-exercise": [
    ...baseHeaders,
    "Exercise Type",
    "Instructions",
    "Starting Scramble",
    "Solution",
    "Hint",
    "Question",
    "Correct Answer",
    "Answer Options",
  ],
  "cube-timer": [
    ...baseHeaders,
    "Instructions",
    "Scramble Type",
    "Fixed Scramble",
    "Inspection",
    "Method",
  ],
  lesson: [...baseHeaders, "Content", "Cube Demonstrations"],
  note: [...baseHeaders, "Content", "Cube Demonstrations"],
};

// Each demonstration occupies one line: Title | moves | optional starting scramble.
export function parseDemonstrations(value) {
  return lines(value).map((line) => {
    const parts = line.split("|").map((part) => part.trim());
    if (parts.length === 1) return { title: "", moves: parts[0], setup: "" };
    if (parts.length > 3)
      throw new Error(
        "Write each cube demonstration as Title | Moves | Starting Scramble.",
      );
    return { title: parts[0], moves: parts[1], setup: parts[2] || "" };
  });
}

export function serializeDemonstrations(list) {
  return list
    .map(
      (d) =>
        `${d.title.replace(/\|/g, "/")} | ${d.moves}${d.setup ? ` | ${d.setup}` : ""}`,
    )
    .join("\n");
}

export function importRow(type, row) {
  try {
    const puzzle = importedPuzzle(row.Puzzle);
    if (type === "lesson" || type === "note") {
      const content = paragraphs(row.Content);
      const demos = buildDemonstrations(
        parseDemonstrations(row["Cube Demonstrations"]),
        puzzle,
      );
      if (!content && !demos.length)
        throw new Error("Add content or a cube demonstration.");
      return {
        content,
        ...(demos.length ? { cube: { puzzle, demonstrations: demos } } : {}),
        detail:
          str(row.Content).slice(0, 80) ||
          `${demos.length} cube demonstration(s)`,
      };
    }
    const input = {
      puzzle,
      setup: row["Starting Scramble"],
      method: row.Method,
      stage: row.Stage,
      familiarity: row.Familiarity,
      hint: row.Hint,
      question: row.Question,
      answer: row["Correct Answer"],
      options: row["Answer Options"],
      alternatives: row["Alternative Algorithms"],
      inspection: row.Inspection,
      scrambleMode: row["Scramble Type"],
      mode: row["Exercise Type"],
    };
    if (type === "interactive-cube") input.moves = row["Demonstration Moves"];
    if (type === "cube-algorithm") input.moves = row.Algorithm;
    if (type === "cube-exercise") input.moves = row.Solution;
    if (type === "cube-timer") input.setup = row["Fixed Scramble"];
    const cube = buildCube(type, input);
    return {
      instructions: str(
        type === "cube-algorithm" ? row.Explanation : row.Instructions,
      ),
      cube,
      detail:
        cube.moves ||
        str(row.Instructions).slice(0, 80) ||
        getPuzzle(puzzle).name,
    };
  } catch (error) {
    throw new Error(`${row.Title || "Imported entry"}: ${error.message}`);
  }
}

function fail() {
  throw new Error("The backup contains invalid Rubik’s Cube content.");
}

export function validateCubeEntry(entry) {
  const cube = entry.cube;
  if (cube == null) {
    if (isCubeType(entry.type)) fail();
    return;
  }
  if (typeof cube !== "object" || Array.isArray(cube)) fail();
  if (cube.puzzle != null && (typeof cube.puzzle !== "string" || !cube.puzzle))
    fail();

  // Preserve data for a future puzzle variant even if this version cannot display it.
  let puzzle;
  try {
    puzzle = getPuzzle(puzzleId(cube.puzzle));
  } catch {
    return;
  }
  for (const field of [
    "setup",
    "currentSetup",
    "moves",
    "method",
    "stage",
    "hint",
    "question",
    "answer",
    "familiarity",
    "mode",
    "scrambleMode",
  ]) {
    if (cube[field] != null && typeof cube[field] !== "string") fail();
  }
  for (const field of ["setup", "currentSetup", "moves"])
    if (cube[field]) puzzle.parse(cube[field]);
  for (const field of ["alternatives", "options"]) {
    if (
      cube[field] != null &&
      (!Array.isArray(cube[field]) ||
        cube[field].some((v) => typeof v !== "string"))
    )
      fail();
  }
  for (const alternative of cube.alternatives || []) puzzle.parse(alternative);
  if (cube.current != null) {
    if (
      !Array.isArray(cube.current) ||
      cube.current.some((v) => typeof v !== "string")
    )
      fail();
    for (const move of cube.current) puzzle.applyMove(puzzle.solved(), move);
  }
  if (cube.demonstrations != null) {
    if (!Array.isArray(cube.demonstrations)) fail();
    for (const d of cube.demonstrations) {
      if (
        !d ||
        typeof d !== "object" ||
        typeof d.title !== "string" ||
        typeof d.moves !== "string" ||
        typeof d.setup !== "string"
      )
        fail();
      puzzle.parse(d.moves);
      puzzle.parse(d.setup);
    }
  }
  if (isCubeType(entry.type)) {
    if (entry.type === "cube-algorithm" && !cube.moves) fail();
    if (entry.type === "cube-exercise") {
      if (!["moves", "recognition"].includes(cube.mode)) fail();
      if (cube.mode === "moves" && !cube.moves) fail();
      if (cube.mode === "recognition" && (!cube.question || !cube.answer))
        fail();
    }
    if (entry.type === "cube-timer") {
      if (!["random", "fixed", "none"].includes(cube.scrambleMode)) fail();
      if (cube.scrambleMode === "fixed" && !cube.setup) fail();
      if (cube.inspection != null && typeof cube.inspection !== "boolean")
        fail();
    }
  }
}

export function validateCubeSession(session) {
  if (!["cube-solve", "cube-exercise"].includes(session.kind)) return;
  if (!Number.isFinite(session.durationSeconds) || session.durationSeconds < 0)
    fail();
  if (session.kind === "cube-solve") {
    if (!Number.isFinite(session.durationMs) || session.durationMs < 0) fail();
    if (!["", "+2", "DNF"].includes(session.penalty || "")) fail();
    if (session.note != null && typeof session.note !== "string") fail();
    if (session.scramble != null && typeof session.scramble !== "string")
      fail();
  }
}
