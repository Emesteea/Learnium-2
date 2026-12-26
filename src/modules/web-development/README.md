# Web Development Module

The Web Development module (`web-development`) provides lessons, a coding studio, coding exercises, projects, and a library of code snippets and notes.

## Using the module

Create a challenge and select **Web Development**. Choose the starter pathway or begin with an empty challenge.

- **Overview** shows learning progress and lets you continue where you stopped.
- **Learn** contains editable topics, subtopics, lessons, and competency assessments.
- **Studio** supports quick experiments and multi-file workspaces using HTML, CSS, and JavaScript.
- **Practice** contains coding and debugging exercises with optional automated tests.
- **Projects** tracks projects built in Studio and external projects developed on your computer.
- **Library** stores code snippets, notes, glossary terms, and bookmarks.
- **Utilities** provides JSON, URL encoding, Base64, and timestamp tools.

Studio saves drafts automatically. **Save checkpoint** stores a version that you can restore with **Reset**. Reset can also restore the original code.

## Execution

Code runs in a sandboxed iframe without access to Learnium's page or storage. External network access is disabled by default and can be enabled for each workspace.

The entry page is `index.html`, or the first HTML file. Local CSS and JavaScript files are included automatically, including files referenced by the HTML. Local ES modules are supported. A workspace supports up to 30 text files, each up to 200 KB.

Node.js servers, databases, and framework build tools run outside Learnium. Use an external project to record that work.

## Data

All module data is stored in Learnium Core under `module:web-development:<challengeId>` and is included in Learnium's central backups. Library items can be copied to another Web Development challenge.

Progress counts completed lessons, exercises, and projects. Saving snippets and using utilities do not change learning progress.
