# The stack

Vef, a library to make web pages in Hago, a language that looks like Haskell and compiles to Go; here the
page is WebAssembly. All of it is installed. `Main.hgo` opens the page of `Page.hgo`.

It is newer than what you know, so read its documentation for agents first:
`../vef/AGENTS.md`. The modules of Vef are in
`../vef/Vef/`, and programs that work in its `examples/` and `apps/`.
Hago's library, a page for each module, is in `../hago/docs/library/`.
Read those, and change nothing there.

`hago` and `vef` are on the `PATH`.

    hago check Main.hgo             # types
    hago test                       # the tests, *Test.hgo
    vef web . -base / -o out        # builds into out/
