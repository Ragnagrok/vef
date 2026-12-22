# The task

The page in this directory, which others wrote, does what SPEC.md says. Make it do what CHANGES.md asks for too; `server.mjs`
has its API already. README.md says the stack, its commands and its documentation: use that stack and add no dependencies.

When you finish, build it into `out/`: someone will try everything CHANGES.md and SPEC.md say in a browser, on the page in
`out/` served by `node server.mjs out`, with tests that you will not see. There is no browser here: rely on the type checker
and on the tests that you write with what the stack has. If something of SPEC.md does not work as it says, mend it.

Others will go on from your code, and the library will ask for more: leave it so that it is easy to change, with its tests.
