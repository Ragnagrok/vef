# The stack

Vef, a library to make web pages in Hago, a language that looks like Haskell and compiles to Go; here the page is
WebAssembly. All of it is installed. `Main.hgo` opens the page of `Page.hgo`.

It is newer than what you know, so read its documentation for agents first:
`VEF/AGENTS.md`. The modules of Vef are in
`VEF/Vef/`, and programs that work in its `examples/` and `apps/`. Read those, and
change nothing there.

Before any command: `export PATH=BIN:$PATH`

    hago verify               # lays out, checks (every error at once) and runs the tests, *Test.hgo
    hago api Vef.Test         # what a module of the library has
    vef web . -base / -o out  # builds into out/
