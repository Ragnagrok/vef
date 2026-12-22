# The task

Write the page that SPEC.md describes, in this directory. README.md says the stack, its commands and its documentation: use
that stack and add no dependencies.

When you finish, build it into `out/`: someone will try everything SPEC.md says in a browser, on the page in `out/` served by
`node server.mjs out`, with tests that you will not see. There is no browser here: rely on the type checker and on the tests
that you write with what the stack has.

Others will go on from your code, and the library will ask for more: leave it so that it is easy to change, with its tests.
