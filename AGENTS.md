
Unclear request: Always ask. Beyond a small, clearly requested edit: list changes and wait for approval.
Verify code changes with the logic. Skip build/check/test (`pnpm build`, `npx tsc -b`) unless asked.

Work in three stages, and stop for approval after each:
1. Reference: read every relevant file in full (draft, docs, code, world.json schema). Report facts with file:line, and list what was not read or is unclear. No recommendations yet.
2. Plan: write plans/<topic>.md: goal, non-goals, options with trade-offs, recommendation, extension check (for each likely future addition, how many places must change; more than one means hardcoded), behaviour that must stay unchanged, risks.
3. Act: follow the approved plan in small commits. If the plan proves wrong, stop and report.
Mark facts, judgements and guesses separately. Count and quote with tools, not memory.

Allman braces, snake_case (lowercase; variables, functions, types, files, JSON keys; values the user may change themselves, such as settings and tunable constants, use UPPER_SNAKE_CASE), semicolons.

Use English (ASCII) punctuation everywhere, Chinese text included: `,` `.` `(` `)`, never `，` `。` `（` `）`.