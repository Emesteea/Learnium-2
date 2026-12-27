# Web Development Module

The Web Development module (`web-development`) is an interactive syllabus that uses the same layout and common content as General.

## Using the module

Create a challenge and select **Web Development**. The challenge opens directly into its syllabus. An empty challenge offers **Add starter lessons** for HTML, CSS, and JavaScript.

Use **Items** to organise topics and subtopics. At every level, **Add** and **Import** provide:

- Common content: Item, Lesson, Note, Quiz, Flashcards, Exercise, and Material.
- Web Development tools: Coding Workspace, Code Snippet, Project, and Developer Utility.

Lessons and notes can contain code examples with **Try this example**, which opens a Coding Workspace in the same Item. Exercises can use code or written answers. Coding Workspaces save automatically, and **Save as note** creates a Note in the same Item. A Code Snippet keeps HTML, CSS, and JavaScript next to a live preview. **Expand** and **Restore** change the editor layout without replacing the current editor.

**Import** supports Excel templates for each content type. **Import → Code files** creates a Coding Workspace from selected files.

## Execution

Code runs in a sandboxed iframe without access to Learnium's page or storage. External network access is disabled by default and can be enabled under **More options**.

The entry page is `index.html`, or the first HTML file. Local CSS and JavaScript files are included automatically. Local ES modules are supported. A workspace supports up to 30 text files, each up to 200 KB.

Node.js servers, databases, and framework build tools run outside Learnium. Create a Project and choose **On my computer** to track that work.

## Data

Content is stored in Learnium Core's shared entries, sessions, and settings stores and is included in central backups. Content saved by the earlier tab-based version is converted automatically when its challenge is opened. Older backups are converted in the same way after restoration.
