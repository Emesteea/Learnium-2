import { getModule, listDisciplines } from './modules.js';
import { SHARED_TOOLS } from './module-guide/template.js';
import { COMMON_TYPES, PRACTICE_TYPES, isSharedType } from './syllabus/utils/index.js';
import { escapeHtml as esc } from './utils.js';

const REFERENCE = {
  description: 'A file you upload, such as a PDF or document.',
};

export const ADDED_IN_CHALLENGE = 'Added inside a challenge.';
export const IMPORTED_IN_CHALLENGE = 'Imported inside a challenge.';

function sharedEntry(type) {
  const guide = type.id === 'material' ? REFERENCE : SHARED_TOOLS[type.id];
  return {
    id: type.id,
    label: type.label,
    description: guide?.description || '',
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
  return {
    id: type.id,
    label: type.label,
    description: type.description || '',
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
    specialised: catalogModules().map((module) => ({
      id: module.id,
      name: module.name,
      href: `#/modules/${module.id}`,
      tools: specialisedTypes(module).map((type) => specialisedEntry(module, type)),
    })),
    practice: PRACTICE_TYPES.map(sharedEntry),
  };
}

function toolMarkup(tool) {
  const importOnly = tool.importOnly ? ' <span class="tools-catalog-flag">Import only</span>' : '';
  return `<li class="tools-catalog-tool" data-tool="${esc(tool.id)}">
      <p class="tools-catalog-name"><strong>${esc(tool.label)}</strong>${importOnly}</p>
      <p>${esc(tool.description)}</p>
      <p class="small-muted">${esc(tool.note)} <a href="${esc(tool.href)}">Full guide on Modules</a></p>
    </li>`;
}

export function toolsCatalogMarkup(catalog = toolsCatalog()) {
  const specialised = catalog.specialised.map((module) => `<section class="tools-catalog-discipline" data-discipline="${esc(module.id)}">
      <h3><a href="${esc(module.href)}">${esc(module.name)}</a></h3>
      ${module.tools.length
        ? `<ul class="tools-catalog-list">${module.tools.map(toolMarkup).join('')}</ul>`
        : '<p class="small-muted">This discipline has no specialised tools. It uses Common Tools and Quiz &amp; Practice Tools.</p>'}
    </section>`).join('');
  return `<section class="home-page tools-catalog-page">
    <div class="page-sticky"><div class="page-heading-row"><h1>Tools</h1></div></div>
    <p class="page-lede">These are the tool types available now. Add or import them inside a challenge. The Modules pages hold the full guides.</p>
    <section class="tools-catalog-section" data-group="common">
      <h2>Common Tools</h2>
      <p class="small-muted">The same in every discipline.</p>
      <ul class="tools-catalog-list">${catalog.common.map(toolMarkup).join('')}</ul>
    </section>
    <section class="tools-catalog-section" data-group="specialised">
      <h2>Specialised Tools</h2>
      <p class="small-muted">Each group belongs to one discipline.</p>
      ${specialised}
    </section>
    <section class="tools-catalog-section" data-group="practice">
      <h2>Quiz &amp; Practice Tools</h2>
      <p class="small-muted">The same in every discipline.</p>
      <ul class="tools-catalog-list">${catalog.practice.map(toolMarkup).join('')}</ul>
    </section>
  </section>`;
}
