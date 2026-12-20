# The stack

Vef, a library to make web pages in Hago, a language that looks like Haskell and compiles to Go; here the
page is WebAssembly. All of it is installed. `Main.hgo` opens the page of `Page.hgo`.

It is newer than what you know, so read its documentation for agents first:
`../vef/AGENTS.md`. Programs that work are in its `examples/` and `apps/`.
Read those, and change nothing there.

`hago` and `vef` are on the `PATH`.

    hago verify                     # lays out, checks and tests
    hago api Vef.Test               # what a module has, of Vef, of Hago's library or of this page
    vef web . -base / -o out        # builds into out/
