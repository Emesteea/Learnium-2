import { naturalCompare } from '../utils.js';

export const MODULE_SORTS = [['default', 'Default order'], ['name-asc', 'Name A–Z'], ['name-desc', 'Name Z–A'], ['tools', 'Most specialised tools']];

const toolCount = (module) => module.guide?.tools?.length || 0;

// Finds modules by name, description, or specialised tool.
export function browseModules(modules, { search = '', sort = 'default' } = {}) {
  const words = search.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const found = modules.filter((module) => {
    const { summary = '', purpose = '', tools = [] } = module.guide || {};
    const text = [module.name, summary, purpose, ...tools.map((tool) => tool.label)].join(' ').toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
  const byName = (a, b) => naturalCompare(a.name, b.name);
  if (sort === 'name-asc') found.sort(byName);
  else if (sort === 'name-desc') found.sort((a, b) => byName(b, a));
  else if (sort === 'tools') found.sort((a, b) => toolCount(b) - toolCount(a) || byName(a, b));
  return found;
}
