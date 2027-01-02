# Web Development Module

The Web Development module (`web-development`) is an interactive syllabus that uses the same layout and common content as General.

## Using the module

Create a challenge and select **Web Development**. The challenge opens directly into its syllabus.

Use **Items** to organise topics and subtopics. At every level, **Add** and **Import** provide:

- Common Tools: Item, Note, Lesson, and Reference. Notes and Lessons come from Core, including an edit mode options bar, a reading mode options bar for highlights, comments, copy, and save or discard, code blocks, and multi-page Lessons whose contents show page numbers and, when heading numbering is on, heading numbers.
- Specialised Tools: Coding Workspace, Project, Developer Utility, and Code files (Import only).
- Quiz & Practice Tools: Quiz, Flashcards, and Exercise.

Coding Workspaces save automatically, and **Save as note** creates an ordinary Note containing the code as text in the same Item.

**Import** supports Excel templates for each content type. **Import → Code files** creates a Coding Workspace from selected files.

## Execution

Code runs in a sandboxed iframe without access to Learnium's page or storage. External network access is disabled by default and can be enabled under **More options**.

The entry page is `index.html`, or the first HTML file. Local CSS and JavaScript files are included automatically. Local ES modules are supported. A workspace supports up to 30 text files, each up to 200 KB.

Node.js servers, databases, and framework build tools run outside Learnium. Create a Project and choose **On my computer** to track that work.

## Data

Content is stored in Learnium Core's shared entries, sessions, and settings stores and is included in central backups. Content saved by the earlier tab-based version is converted automatically when its challenge is opened. Older backups are converted in the same way after restoration. Code examples and coding-exercise data that earlier versions attached to shared tools are removed automatically.
