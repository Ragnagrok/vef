# Vef

Web pages in [Hago](https://github.com/Ragnagrok/hago), in the style of [Elm](https://elm-lang.org),
compiled to WebAssembly; and Elm's twenty-seven examples written with it. They run, next to their
code, at [hago.ragnagrok.com](https://hago.ragnagrok.com/en/vef).

```haskell
import Prelude hiding (div)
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

It needs [`hago`](https://github.com/Ragnagrok/hago) on the `PATH` (or in `HAGO`) and Go 1.25 or
later:

```sh
go run ./cmd/vef serve examples/buttons        # and open http://localhost:8080
go run ./cmd/vef web examples/buttons -o out   # or leave the page in out/
```

`-tinygo` builds the page with [TinyGo](https://tinygo.org), which has to be installed (or `TINYGO`
say where it is): some 130 KB compressed in place of 750, as fast, and some seconds more to build.
A page that stops threads (`timeout`, `race`, `withAsync`, `cancel`) cannot be built so.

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
| `apps/tasks/` | a page and its server, which share the calls of `Api.hgo` |
| `cmd/vef/` | what builds a page and shows it |
| `VefTest.hgo` | the tests that need no browser (`hago test`) |
| `tools/browser.mjs` | drives each example in a browser |
| `tools/app.mjs` | drives `apps/tasks` and its server in a browser |
| `tools/art.py` | draws the examples' images |

`./check.sh` runs the tests, checks the formatting, and builds every example. With a browser,
`npm install --no-save playwright && npx playwright install chromium`, it also drives them.

## A page of several addresses, and its server

[`apps/tasks`](apps/tasks) shares with its server a record of the calls it answers
(`Network.HTTP.Call`), and the page makes them with `Vef.Http.ask`. Each of its views has an address
(`Vef.Url`, and `pages` of `Vef`), which the server answers with the same page, so `-base` says
where the first of them is:

```sh
go run ./cmd/vef web apps/tasks -base /               # the page, into apps/tasks/web
hago run apps/tasks/Server.hgo apps/tasks/web 8080    # and its server
```

## What is not here

- **Dragging** is the browser's own events, and there is nothing for sound or storage.

## Licence

MIT. The examples, and the interface of `Vef.Playground`, are Elm's, under
[its licence](examples/LICENSE).
