<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo.svg">
  <img src="docs/logo-light.svg" alt="" width="120">
</picture>

# Vef

Vef is a library for making web pages and applications in [Hago](https://github.com/Ragnagrok/hago),
without writing JavaScript, in the style of [Elm](https://elm-lang.org). They run in the browser,
compiled to WebAssembly, or in their server. Elm's twenty-seven examples, written with it, run next
to their code at [hago.ragnagrok.com](https://hago.ragnagrok.com/en/vef).

```haskell
import Vef
import Vef.Html

main :: IO ()
main = page Page {start = 0, update, view}

data Msg = Increment | Decrement

update :: Msg -> Int -> Int
update Increment count = count + 1
update Decrement count = count - 1

view :: Int -> Html Msg
view count =
  div []
    [ button [onClick Decrement] [text "-"]
    , div [] [text (show count)]
    , button [onClick Increment] [text "+"]
    ]
```

[docs/site.md](docs/site.md) says how programs are written and how it works, and each module starts
with what it is for.

## Running an example

It needs [`hago`](https://github.com/Ragnagrok/hago) on the `PATH` (or in `HAGO`) and Go 1.27 or
later:

```sh
go run ./cmd/vef serve examples/buttons        # and open http://localhost:8080
go run ./cmd/vef web examples/buttons -o out   # or leave the page in out/
```

`-tinygo` builds the page with [TinyGo](https://tinygo.org), which has to be installed (or `TINYGO`
say where it is): some 130 KB compressed in place of 750, as fast, and some seconds more to build.

An example is a directory with its `Main.hgo` and the files its page asks for. They are Elm's, but
for two: Mario is a viking here and Thwomp a runestone, since those drawings are Nintendo's.
[`examples/examples.json`](examples/examples.json) has them in Elm's order.

## Using it in a program

Vef is a package: a Go module with Hago modules in it.

```sh
go mod init example.com/counter
go get github.com/Ragnagrok/vef
go run github.com/Ragnagrok/vef/cmd/vef serve .
```

The page is one that only starts the program, in the element whose id is `vef`. For another, put an
`index.html` next to `Main.hgo` that does what [this one](cmd/vef/index.html) does.

## What is where

| | |
| --- | --- |
| `Vef.hgo`, `Vef/` | the modules |
| `dom/`, `gl/` | the Go they call: the browser's page, and WebGL |
| `bench/` | a table of thousands of rows, as js-framework-benchmark's |
| `apps/tasks/` | a page and its server, which share the calls of `Api.hgo`, and its tests |
| `apps/shop/` | three pages as those of an office, in the browser or in their server |
| `bench/agents/` | the same page written by agents in React, Effect UI and Vef, and what it cost |
| `AGENTS.md` | what an agent needs to write a page, with a program and its test |
| `cmd/vef/` | what builds a page and shows it |
| `VefTest.hgo` | the tests that need no browser (`hago test`) |
| `tools/browser.mjs` | drives each example in a browser |
| `tools/app.mjs` | drives `apps/tasks` and its server in a browser |
| `tools/live.mjs`, `tools/odd/` | a page that runs in its server, with a slow network and without one |
| `tools/art.py` | draws the examples' images |

`./check.sh` runs the tests, checks the formatting, and builds every example. With a browser,
`npm install --no-save playwright && npx playwright install chromium`, it also drives them.

## A page of several addresses, and its server

[`apps/tasks`](apps/tasks) shares with its server a record of the calls it answers
(`Network.HTTP.Call`), and the page makes them with `Vef.Http.ask`. Each of its views has an address
(`Vef.Url`, and `pages` of `Vef`), which the server answers with the same page, so `-base` says
where the first of them is:

```sh
go run ./cmd/vef web apps/tasks -base /                 # the page, into apps/tasks/web
hago run -i . apps/tasks/Server.hgo browser 8080        # and its server
```

## The page made by its server

This is an experiment, `Vef.Server`. The program of `apps/tasks` (`Page.hgo`) runs in three ways, and
the same test drives them all:

| | Where it runs | The browser gets | The list is seen | A click is seen |
|---|---|---|---|---|
| `browser` | the browser | 490 bytes, and the program | after 44 ms | after 0.8 ms |
| `rendered` | the browser, from the page the server made | the page, and the program | after 10 ms | after 0.7 ms |
| `live` | the server | the page, and 3.4 KB of JavaScript | after 8 ms | after 4.4 ms, and the network |

The times are on one machine, with nothing to wait for from a network: there, `browser` has to bring
the program first, 200 KB with TinyGo, and then the list. The sizes of scripts are compressed.

- **`rendered`** sends the page as HTML, as it is when the commands it starts with have ended, with
  its model. `resuming` goes on from there in the browser, with the elements that are there.
- **`live`** keeps the program in the server while the page is open: some 100 KB of memory each with
  its connection, of which 12 are the program's. The browser tells it what happens, and makes the
  changes that come back. What is written in a field while the network is slow is not lost, nor is
  what happens while there is none, for a minute.

In a page that is `live`, what the program needs of the browser is asked through the network: the
size of the window, the files a user chooses, which go to the server when they are read, and an
image for `Vef.WebGL`. What that paints is sent as what to do, and a mesh once; 1.6 KB more of
JavaScript do it. What moves goes at thirty frames a second at most, and what `preventing` prevents is
decided before the key is pressed.

Its state is in one server's memory. With several, `liveAmong` has each request go on to the server
that has the page, whichever got it, so what is in front of them need not know of pages. A server
that is replaced makes its open pages load again.

## What is not here

- **Dragging** is the browser's own events, and there is nothing for sound or storage.

## Licence

MIT. The examples, and the interface of `Vef.Playground`, are Elm's, under
[its licence](examples/LICENSE).
