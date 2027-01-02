export const SPECIAL_TYPES = [
  {
    id: 'coding-workspace',
    label: 'Coding Workspace',
    plural: 'Coding Workspaces',
    icon: '⌨',
    category: 'activity',
    specialised: true,
  },
  { id: 'project', label: 'Project', plural: 'Projects', icon: '◆', category: 'activity', specialised: true },
  {
    id: 'developer-utility',
    label: 'Developer Utility',
    plural: 'Developer Utilities',
    icon: '⚙',
    category: 'activity',
    specialised: true,
  },
  {
    id: 'code-files',
    label: 'Code files',
    plural: 'Code files',
    icon: '⇧',
    category: 'activity',
    specialised: true,
    importOnly: true,
    description: 'Creates a Coding Workspace from selected text files.',
  },
];
