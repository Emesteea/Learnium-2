import { FACES, cube3 } from "../puzzles/cube3.js";

const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const add = (a, b) => a.map((v, i) => v + b[i]);
const scale = (a, n) => a.map((v) => v * n);
const fmt = (n) => Number(n.toFixed(2));

function tangents(normal) {
  if (normal[0])
    return [
      [0, 1, 0],
      [0, 0, 1],
    ];
  if (normal[1])
    return [
      [1, 0, 0],
      [0, 0, 1],
    ];
  return [
    [1, 0, 0],
    [0, 1, 0],
  ];
}

function netPosition(sticker) {
  const [x, y, z] = sticker.position;
  switch (sticker.face) {
    case "U":
      return [3 + x + 1, z + 1];
    case "L":
      return [z + 1, 3 + 1 - y];
    case "F":
      return [3 + x + 1, 3 + 1 - y];
    case "R":
      return [6 + 1 - z, 3 + 1 - y];
    case "B":
      return [9 + 1 - x, 3 + 1 - y];
    case "D":
      return [3 + x + 1, 6 + 1 - z];
  }
}

function renderNet(state, label) {
  const cells = cube3.stickers
    .map((s, i) => {
      const [x, y] = netPosition(s);
      return `<rect x="${x * 24 + 2}" y="${y * 24 + 2}" width="21" height="21" rx="3" fill="${FACES[state[i]].color}" stroke="#20252b" stroke-width="2"><title>${FACES[s.face].name}</title></rect>`;
    })
    .join("");
  const letters = cube3.stickers
    .map((s, i) => {
      if (!s.position.every((v, axis) => v === s.normal[axis])) return "";
      const [x, y] = netPosition(s);
      const fill = ["U", "D"].includes(state[i]) ? "#20252b" : "#fff";
      return `<text x="${x * 24 + 12.5}" y="${y * 24 + 12.5}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="700" fill="${fill}">${s.face}</text>`;
    })
    .join("");
  return `<svg class="rc-svg rc-net" viewBox="-2 -2 292 220" role="img" aria-label="${label}">${cells}${letters}</svg>`;
}

export function renderCube3(state, options = {}) {
  const label = options.label || "3×3 Rubik’s Cube";
  if (options.flat) return renderNet(state, label);

  const azimuth = ((options.azimuth ?? 45) * Math.PI) / 180;
  const elevation = ((options.elevation ?? 30) * Math.PI) / 180;
  const direction = [
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.cos(azimuth),
  ];
  const right = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  const up = [
    -Math.sin(elevation) * Math.sin(azimuth),
    Math.cos(elevation),
    -Math.sin(elevation) * Math.cos(azimuth),
  ];
  const project = (p) =>
    `${fmt(150 + dot(p, right) * 43)},${fmt(125 - dot(p, up) * 43)}`;
  const animation = options.animation;
  const info = animation ? cube3.moveInfo(animation.move) : null;
  const polygons = [];

  cube3.stickers.forEach((s, i) => {
    const moving = Boolean(info?.affected[i]);
    const transform = (v) =>
      moving ? cube3.rotate(v, info.axis, info.turns * animation.progress) : v;
    const normal = transform(s.normal);
    if (dot(normal, direction) <= 0.001) return;
    const [a, b] = tangents(s.normal);
    const centre = add(s.position, scale(s.normal, 0.5));
    const corners = (size) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]
        .map(([u, v]) =>
          project(
            transform(add(centre, add(scale(a, u * size), scale(b, v * size)))),
          ),
        )
        .join(" ");
    polygons.push({
      depth: dot(transform(centre), direction),
      outer: corners(0.5),
      inner: corners(0.43),
      color: FACES[state[i]].color,
    });
  });

  polygons.sort((a, b) => a.depth - b.depth);
  const body = polygons
    .map(
      (p) =>
        `<polygon points="${p.outer}" fill="#20252b" stroke="#20252b" stroke-width="1.5" stroke-linejoin="round"/><polygon points="${p.inner}" fill="${p.color}" stroke="${p.color}" stroke-width="1" stroke-linejoin="round"/>`,
    )
    .join("");
  return `<svg class="rc-svg" viewBox="0 0 300 250" role="img" aria-label="${label}">${body}</svg>`;
}
