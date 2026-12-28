import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listDisciplines } from '../src/core/modules.js';
import { FALLBACK_COLORS, MODULE_COLORS, RESERVED_COLORS, challengeOrigin, challengeTileAttributes, moduleColor } from '../src/core/module-colors.js';

const MIN_HUE_DISTANCE = 25;
const GREY_CHROMA = 0.05;

// OKLCH, where equal hue steps look about equally different.
function lch(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { chroma: Math.hypot(a, c), hue: (Math.atan2(c, a) * 180 / Math.PI + 360) % 360 };
}

function reservedMatch(hex) {
  const color = lch(hex);
  if (color.chroma < GREY_CHROMA) return null;
  return Object.keys(RESERVED_COLORS).find((name) => {
    const difference = Math.abs(color.hue - lch(RESERVED_COLORS[name]).hue);
    return Math.min(difference, 360 - difference) < MIN_HUE_DISTANCE;
  }) || null;
}

test('no module colour is close to official purple, completed green or error red', () => {
  for (const [id, color] of [...Object.entries(MODULE_COLORS), ...FALLBACK_COLORS.map((color) => ['fallback', color])]) {
    assert.equal(reservedMatch(color), null, `${id} ${color} is too close to a reserved colour`);
  }
  for (const [color, name] of [['#6b4ea0', 'official'], ['#7c5cd6', 'official'], ['#2f6f4e', 'completed'], ['#c0392b', 'danger']]) {
    assert.equal(reservedMatch(color), name);
  }
});

test('every registered and planned module has its own approved colour', () => {
  const registry = readFileSync(new URL('../src/modules/registry.js', import.meta.url), 'utf8');
  const registered = [...registry.matchAll(/from ['"]\.\/([^/]+)\/index\.js['"]/g)].map((match) => match[1]);
  assert.ok(registered.length >= 4);
  for (const id of [...registered, ...listDisciplines().map((discipline) => discipline.id)]) assert.ok(Object.hasOwn(MODULE_COLORS, id), `Add a colour for ${id} to MODULE_COLORS`);
  const all = [...Object.values(MODULE_COLORS), ...FALLBACK_COLORS];
  assert.equal(new Set(all).size, all.length);
  for (const id of ['unknown-module', 'constructor', '', undefined]) assert.ok(FALLBACK_COLORS.includes(moduleColor(id)));
});

test('tiles know where a challenge came from', () => {
  assert.equal(challengeOrigin({}), 'own');
  assert.equal(challengeOrigin({ communityPublication: { listingId: 'mine' } }), 'own');
  assert.equal(challengeOrigin({ community: { listingId: 'a', source: 'community', creatorName: 'Ana' } }), 'community');
  assert.equal(challengeOrigin({ community: { listingId: 'a', source: 'official', creatorName: 'Learnium' } }), 'official');
  assert.equal(challengeOrigin({ community: { listingId: 'a', creatorName: 'Learnium' } }), 'official');
  assert.equal(challengeOrigin({ community: { listingId: 'a', creatorName: 'Ana' } }), 'community');
  assert.match(challengeTileAttributes('chess', 'own'), new RegExp(MODULE_COLORS.chess));
  assert.doesNotMatch(challengeTileAttributes('chess', 'official'), /--module-color/);
});
