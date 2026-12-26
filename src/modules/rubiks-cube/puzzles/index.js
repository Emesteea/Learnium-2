import { cube3 } from "./cube3.js";
import { renderCube3 } from "../components/cube3-view.js";

export const DEFAULT_PUZZLE = "3x3";

// Shared tools use this interface. Only the 3×3 cube is implemented in this version.
const puzzles = new Map([[cube3.id, { ...cube3, render: renderCube3 }]]);

export function puzzleId(value) {
  return value || DEFAULT_PUZZLE;
}

export function getPuzzle(value) {
  const id = puzzleId(value);
  const puzzle = puzzles.get(id);
  if (!puzzle)
    throw new Error(`Puzzle “${id}” is not supported in this version.`);
  return puzzle;
}

export function importedPuzzle(value) {
  const text = String(value || "")
    .trim()
    .toLowerCase();
  if (!text || ["3x3", "3×3", "3x3x3", "3×3×3"].includes(text))
    return DEFAULT_PUZZLE;
  return getPuzzle(text).id;
}
