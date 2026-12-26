// Coordinates: x points right, y points up, and z points towards the viewer.
export const FACES = {
  U: { name: "Up", color: "#f8f8f4", normal: [0, 1, 0] },
  R: { name: "Right", color: "#d64545", normal: [1, 0, 0] },
  F: { name: "Front", color: "#2e9d62", normal: [0, 0, 1] },
  D: { name: "Down", color: "#f5cf3d", normal: [0, -1, 0] },
  L: { name: "Left", color: "#f08a32", normal: [-1, 0, 0] },
  B: { name: "Back", color: "#3679d6", normal: [0, 0, -1] },
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const definitions = {};
for (const [face, { normal }] of Object.entries(FACES)) {
  definitions[face] = { axis: normal, layers: [1] };
  definitions[`${face}w`] = { axis: normal, layers: [0, 1] };
}
definitions.M = { axis: FACES.L.normal, layers: [0] };
definitions.E = { axis: FACES.D.normal, layers: [0] };
definitions.S = { axis: FACES.F.normal, layers: [0] };
definitions.x = { axis: FACES.R.normal, layers: [-1, 0, 1] };
definitions.y = { axis: FACES.U.normal, layers: [-1, 0, 1] };
definitions.z = { axis: FACES.F.normal, layers: [-1, 0, 1] };

const STICKERS = [];
for (const [face, { normal }] of Object.entries(FACES)) {
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      let position;
      if (normal[0]) position = [normal[0], a, b];
      else if (normal[1]) position = [a, normal[1], b];
      else position = [a, b, normal[2]];
      STICKERS.push({ position, normal, face });
    }
  }
}
const keyOf = (position, normal) => `${position.join(",")}|${normal.join(",")}`;
const INDEX = new Map(STICKERS.map((s, i) => [keyOf(s.position, s.normal), i]));

// Clockwise when looking at the face from outside is a negative rotation around its outward normal.
export function rotate(vector, axis, turns) {
  const angle = (-turns * Math.PI) / 2;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = cross(axis, vector);
  const d = dot(axis, vector);
  return vector.map((v, i) => {
    const value = v * c + k[i] * s + axis[i] * d * (1 - c);
    const rounded = Math.round(value);
    return Math.abs(value - rounded) < 1e-10 ? rounded + 0 : value;
  });
}

const cache = new Map();
function describe(move) {
  if (cache.has(move)) return cache.get(move);
  const match = /^([URFDLB]w?|[MESxyz])(2'|2|')?$/.exec(move);
  if (!match) throw new Error(`Unknown move “${move}”.`);
  const base = match[1];
  const turns = match[2] === "'" ? -1 : match[2]?.startsWith("2") ? 2 : 1;
  const definition = definitions[base];
  const affected = STICKERS.map((s) =>
    definition.layers.includes(dot(s.position, definition.axis)),
  );
  const permutation = STICKERS.map((s, i) => {
    if (!affected[i]) return i;
    return INDEX.get(
      keyOf(
        rotate(s.position, definition.axis, turns),
        rotate(s.normal, definition.axis, turns),
      ),
    );
  });
  const result = { base, turns, axis: definition.axis, affected, permutation };
  cache.set(move, result);
  return result;
}

function tokenize(text) {
  if (text != null && typeof text !== "string")
    throw new Error("Cube moves must be written as text.");
  const value = String(text || "")
    .replace(/[’‘′`]/g, "'")
    .trim();
  if (value.length > 12000) throw new Error("This move sequence is too long.");
  const tokens = [];
  const pattern =
    /\s+|[(),[\]]|[URFDLB]w|[urfdlb]|[URFDLBMESxyz]|2'|[0-9]+|'/gy;
  let index = 0;
  while (index < value.length) {
    pattern.lastIndex = index;
    const match = pattern.exec(value);
    if (!match)
      throw new Error(
        `Unknown notation near “${value.slice(index, index + 12)}”. Use moves such as R U R' U'.`,
      );
    index = pattern.lastIndex;
    if (!/^\s+$/.test(match[0]))
      tokens.push({ text: match[0], start: match.index, end: index });
  }
  return { value, tokens };
}

export function parse(text = "") {
  const { value, tokens } = tokenize(text);
  let i = 0;

  function suffix(adjacentTo) {
    const token = tokens[i];
    if (!token || token.start !== adjacentTo)
      return { text: "", end: adjacentTo };
    if (token.text === "'" || token.text === "2" || token.text === "2'") {
      i++;
      return { text: token.text === "2'" ? "2" : token.text, end: token.end };
    }
    return { text: "", end: adjacentTo };
  }

  function sequence(nested = false) {
    const result = [];
    while (i < tokens.length) {
      const token = tokens[i++];
      const t = token.text;
      if (t === ",") continue;
      if (t === ")" || t === "]") {
        if (!nested)
          throw new Error(
            "The move sequence has an unmatched closing bracket.",
          );
        return { moves: result, end: token.end };
      }
      if (t === "(" || t === "[") {
        const group = sequence(true);
        let count = 1;
        const next = tokens[i];
        if (next && next.start === group.end && /^\d+$/.test(next.text)) {
          count = Number(next.text);
          i++;
          if (count < 1 || count > 20)
            throw new Error("Repeat a group between 1 and 20 times.");
        }
        for (let n = 0; n < count; n++) result.push(...group.moves);
      } else if (/^(?:[URFDLB]w?|[urfdlb]|[MESxyz])$/.test(t)) {
        const base = /^[urfdlb]$/.test(t) ? `${t.toUpperCase()}w` : t;
        result.push(base + suffix(token.end).text);
      } else {
        throw new Error(
          `Unexpected notation “${t}” in “${value.slice(0, 80)}”.`,
        );
      }
      if (result.length > 1000)
        throw new Error("Use at most 1,000 moves in one sequence.");
    }
    if (nested) throw new Error("The move sequence has an unclosed bracket.");
    return { moves: result };
  }
  return sequence().moves;
}

export function normalize(text = "") {
  return parse(text).join(" ");
}

export function inverseMove(move) {
  const { base, turns } = describe(move);
  if (turns === 2) return `${base}2`;
  return turns === 1 ? `${base}'` : base;
}

export function inverse(text = "") {
  return parse(text).reverse().map(inverseMove).join(" ");
}

export function solved() {
  return STICKERS.map((s) => s.face);
}

export function applyMove(state, move) {
  const { permutation } = describe(move);
  const next = new Array(state.length);
  for (let i = 0; i < state.length; i++) next[permutation[i]] = state[i];
  return next;
}

export function apply(state, text = "") {
  let result = state;
  for (const move of Array.isArray(text) ? text : parse(text))
    result = applyMove(result, move);
  return result;
}

export function isSolved(state) {
  // Whole-cube rotations can move the centres, so compare each face with its centre.
  return Object.keys(FACES).every((face) => {
    const indices = STICKERS.map((s, i) => (s.face === face ? i : -1)).filter(
      (i) => i >= 0,
    );
    return indices.every((i) => state[i] === state[indices[0]]);
  });
}

export function same(a, b) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

export function scramble(length = 25) {
  const faces = Object.keys(FACES);
  const result = [];
  while (result.length < length) {
    const face = faces[Math.floor(Math.random() * faces.length)];
    const axis = FACES[face].normal.findIndex((v) => v !== 0);
    const previous = result[result.length - 1];
    const before = result[result.length - 2];
    const axisOf = (move) => FACES[move[0]].normal.findIndex((v) => v !== 0);
    if (previous && previous[0] === face) continue;
    if (
      previous &&
      before &&
      axisOf(previous) === axis &&
      axisOf(before) === axis
    )
      continue;
    result.push(face + ["", "'", "2"][Math.floor(Math.random() * 3)]);
  }
  return result.join(" ");
}

function describeMove(move) {
  const { base, turns } = describe(move);
  const names = {
    U: "top",
    R: "right",
    F: "front",
    D: "bottom",
    L: "left",
    B: "back",
  };
  let subject;
  if (names[base]) subject = `Turn the ${names[base]} face`;
  else if (base.endsWith("w"))
    subject = `Turn the ${names[base[0]]} face and the layer beside it`;
  else if (base === "M")
    subject = "Turn the middle layer in the same direction as the left face";
  else if (base === "E")
    subject = "Turn the middle layer in the same direction as the bottom face";
  else if (base === "S")
    subject = "Turn the middle layer in the same direction as the front face";
  else
    subject = `Rotate the whole cube in the same direction as ${{ x: "R", y: "U", z: "F" }[base]}`;
  const direction =
    turns === 2 ? "180°" : turns === -1 ? "counter-clockwise" : "clockwise";
  return `${subject}: ${direction}`;
}

export const cube3 = {
  id: "3x3",
  name: "3×3",
  faces: FACES,
  stickers: STICKERS,
  parse,
  normalize,
  inverse,
  inverseMove,
  solved,
  apply,
  applyMove,
  isSolved,
  same,
  scramble,
  describeMove,
  moveInfo: describe,
  rotate,
};
