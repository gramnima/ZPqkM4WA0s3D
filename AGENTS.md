
Unclear request: Always ask. Beyond a small, clearly requested edit: list changes and wait for approval.
Verify code changes with the logic. Skip build and unit tests (`pnpm build`, `npx tsc -b`) unless asked, but run `pnpm test` after file changes to verify architecture boundaries.

Allman braces, snake_case (lowercase; variables, functions, types, files, JSON keys; values the user may change themselves, such as settings and tunable constants, use UPPER_SNAKE_CASE), semicolons.

Use English (ASCII) punctuation everywhere, Chinese text included: `,` `.` `(` `)`, never full-width CJK punctuation.

Workflow and architecture rules:
1. Read `ARCHITECTURE.md` and `STATUS.md` before planning or editing.
2. Pre-code architecture proposal: for any non-trivial change, before writing code, submit a concise proposal and wait for approval covering: (a) modules to add or edit and each module's 1-sentence responsibility, (b) `state` or schema changes and the single owner module, (c) confirmation of zero hardcoded domain IDs and zero reverse dependencies, (d) whether structural refactoring is needed first.
3. Refactor before adding: if a new feature does not fit existing abstractions or pushes a file over ~300-400 lines, propose and execute a split/refactor first instead of adding special-case `if` branches.
4. Hygiene and handoff: delete dead files, unused hooks, and compatibility shims immediately; never hand-edit generated world data; update `ARCHITECTURE.md` and `STATUS.md` whenever module boundaries, stage, or architectural decisions change.