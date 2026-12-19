# The same page, written by agents

[SPEC.md](SPEC.md) is a page of two hundred lines of words: a list with search, filters, an order and an
address, forms that say what is wrong, a change that is seen before the server answers, a dialog, and
what to do when the network fails. An agent gets it with [server.mjs](server.mjs), its API, and a directory
where a page that says "Tools" builds and has a test. It has no browser. Then [judge.mjs](judge.mjs), which
it has not seen, tries 32 things in one.

On 2026-12-19, with Claude Sonnet 5.5 and the same prompt, two runs of each, and two more of Vef once
what the first two tripped on was mended:

| | Right, of 32 | Tokens | Minutes | Calls to tools | Lines of the page | Compressed |
| --- | --- | --- | --- | --- | --- | --- |
| React 19, React Router | 32, 32 | 65k, 65k | 1.2, 1.3 | 5, 5 | 483, 457 | 83 KB |
| Vef | 32, 31 | 118k, 102k | 4.2, 3.0 | 25, 19 | 452, 439 | 1.2 MB |
| Vef, after | 32, 32 | 100k, 100k | 2.9, 2.8 | 16, 15 | 358, 369 | the same; some 450 KB with TinyGo |
| Effect 4.2, `effect/ui` | 32, 32 | 141k, 164k | 3.4, 5.2 | 27, 37 | 557, 660 | 124 KB |

The tokens are those of the agent's whole context at the end.

- **Everybody gets there.** With a specification that says it all, a type checker and tests without a
  browser, what is written is right in the three. That does not tell one from another.
- **React costs the least,** by a third or more: a model has read it thousands of times, writes it at once,
  and has nothing to look up. It was right at the first try, both times.
- **Vef costs less than Effect UI,** the other that a model does not know: there is less to read, and the
  page is shorter than the other two.
- **What cost most in Vef was what was missing or said wrong,** not the language: `DELETE`, a name of the
  library in another module than `AGENTS.md` said, the focus read too soon in a test. Mended, the third
  and fourth runs met no error in the page, but for the test.

Two runs of each say how big the differences are, not more. What is not measured is what comes later: a
change to a page that somebody else wrote, where what the types catch should count for more.
