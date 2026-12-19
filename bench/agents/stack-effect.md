# The stack

Effect 4.2 with its own UI framework, `effect/ui`, in TypeScript, with Vite, and Vitest for the tests. All
of it is installed. `index.html` mounts `src/main.ts`.

It is newer than what you know, so read its documentation for agents first:
`node_modules/effect/AGENTS.md`, and for the UI the guides in `node_modules/effect/ai-docs/src/90_ui/`
(`01_basics/LLMS.md` first, then the one of each topic). The examples there are code that works, and the
source is in `node_modules/effect/src/ui/`.

    npm run check    # types
    npm test         # the tests, src/*.test.ts
    npm run build    # checks the types and builds into out/
