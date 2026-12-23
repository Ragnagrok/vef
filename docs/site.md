# Vef

Vef makes web pages in Hago, in the style of [Elm](https://elm-lang.org): a program is a value, a
function that says the next one when something happens, and another that says how it is seen. The
page is compiled to WebAssembly. These are [Elm's examples](https://elm-lang.org/examples), all
twenty-seven, written in Hago: each runs next to its code.

*Vef* is *web*, and what is woven, in Norse.

## A program

A counter, whole:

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

`update` and `view` are pure. After each message the view is made again, whole, and only what
changed in it changes in the browser.

## Doing things

A program that does more than be seen says it with the model. `pageWith` takes an `update` that
gives the next model and a list of commands, and the subscriptions, which are what it wants to be
told of:

```haskell
main :: IO ()
main = pageWith PageWith {start = (1, []), update, subscriptions = \_ -> [], view}

update :: Msg -> Int -> (Int, [Cmd Msg])
update msg face = case msg of
  Roll -> (face, [perform (NewFace <$> randomRIO (1, 6))])
  NewFace new -> (new, [])
```

**Any action is a command.** Elm has `Task`, `Random.Generator` and a `Cmd` for each library, since
nothing in it does things; here `perform` takes an `IO` and gives its result back as a message. It
runs on a thread of its own, so it can wait: for a server (`Vef.Http`), for a file that the user
chooses (`Vef.File`), or with `threadDelay`.

A subscription is there as long as `subscriptions` says so: a clock that stops is a model whose
list is empty. `every 1000 Tick` gives the time, `onAnimationFrame` each frame, `onKeyDown` the
keyboard.

## Long lists

Elements are compared with those that were in their place. In a list that changes its order, or
grows at the front, `keyed` says which is which, so an element goes on being the same wherever it
is, with what is written in it and the focus:

```haskell
ul [] [li [keyed (show task.id)] [text task.name] | task <- tasks]
```

`remember` goes further: it does not make again a part of the page whose data is the same. It takes
the key, what the part is made from, and the part:

```haskell
tbody [] [remember (show row.id) (row, row.id == chosen) (viewRow chosen row) | row <- rows]
```

The last argument is `Lazy`, so it is only computed when it is needed.

## Several pages

A program of several pages has a type for where it can be, and two functions between it and the
address (`Vef.Url`), which comes with its path in parts:

```haskell
data Route = Home | Task Int | Search String

to :: Route -> Url
to = \case
  Home     -> at []
  Task n   -> at ["tasks", show n]
  Search s -> at ["search"] |> withParam "q" s

from :: Url -> Maybe Route
from url = case url.path of
  []           -> Just Home
  ["tasks", n] -> Task <$> read n
  ["search"]   -> Just (Search (param "q" url))
  _            -> Nothing
```

A new page without an address does not compile. That each address is read as the page it was
written for is a property, which needs no browser: `\r -> from (to r) === Just r`.

`pages` starts the program at the address the browser has, and tells it of the others:

```haskell
main = pages Pages {start, update, subscriptions, title, view, moved = Moved . from}

Moved route -> (model {route}, [])

link (to (Task 3)) [] [text "The third"]
```

A `link` goes there without loading the page again, and is a link as any other: it opens in another
tab, and the browser's buttons go back, to where the page was. `goTo` is the same from `update`.
The server has to give the page at any of its addresses, as `vef serve` does: see `orPage` in
Hago's [HTTP servers](https://hago.ragnagrok.com/en/guide/http-servers#files), and `vef web . -base /`.

## Its server

A page and its server, both in Hago, can share a module that says which calls the server answers,
and what each takes and gives (`Network.HTTP.Call`, of Hago's library):

```haskell
data Api f = Api
  { tasks :: f () [Task]
  , add   :: f String (Either String [Task])
  }
  deriving (Calls)

api :: Api Call
api = calls
```

The page makes a call as a command, and gets what the server gave as a message:

```haskell
Add -> (model, [perform (Added <$> ask api.add model.typed)])
```

A call the server does not have does not compile, nor does a server that forgets to answer one.
What travels is JSON, read at the type the record says, on both sides. Before a new version goes
out, `hago diff --calls v1.2.0` says which calls would fail in a page that someone left open
([Pages left open](https://hago.ragnagrok.com/en/guide/http-servers#pages-left-open)).
[`apps/tasks`](https://github.com/Ragnagrok/vef/tree/main/apps/tasks) is a list of tasks kept by
its server: the page, which has several addresses, the server, and the module they share.

## Made by its server

A page can come already made. `rendered`, of `Vef.Server`, runs the program where the request asks
for it, waits for the commands it starts with, and sends the page as HTML with its model; the
browser goes on from there, with the same elements:

```haskell
program :: Server -> Pages Model Msg

main = pages (resuming (program ownServer))                  -- the page

rendered "/" (directory "web") (\r -> program (serverFor calls r))      -- its server
```

`Server` is whom the program asks: `askTo server api.add model.typed` is a call through the network
in the browser, and in the server a function, with the same types and the same permissions.

`live`, in place of `rendered`, has the program go on in the server. The browser gets the page and
3 KB of JavaScript, which tells the server what happens and makes the changes that come back.

Which of the three is better depends on the page. [`apps/shop`](https://github.com/Ragnagrok/vef/tree/main/apps/shop)
is one program with the orders of a shop, a form and a board whose cards are dragged, and runs in any of
them. On a phone's network, 150 ms away, and with its processor:

| | `live` | `rendered` | in the browser |
| --- | --- | --- | --- |
| The orders are seen | 0.2 s | 0.4 s | 3.0 s |
| and can be searched | 0.6 s | 2.9 s | 3.1 s |
| It weighs, compressed | 5 KB | 444 KB | 444 KB |
| A key, and what is wrong in the field | 156 ms | 17 ms | 18 ms |
| The column under a card that is dragged | 194 ms | 49 ms | 44 ms |
| What the server has to be asked | 160 to 200 ms | 180 to 220 ms | 180 to 230 ms |
| Memory of the server for each page open | 120 to 360 KB | none | none |

So `live` is for what is mostly asking the server: what an office uses, a form, a list with its search.
`rendered` is for a page that answers to each key or to the mouse, or that has to go on with no network.
What is written in a field is never late: the browser shows it at once in the three.

A `live` page can use files, `Vef.WebGL` and the size of the window as the others do. With several
servers behind one address, each says where the others reach it, and they share a secret:

```haskell
liveAmong Among {own = "http://10.0.0.3:8080", secret} "/" blank (\r -> program (serverFor calls r))
```

A page goes on in the server that made it, and the others pass on to it what they are told of it.

## What others change

`await` is a subscription to something that ends when it ends, as a call that the server answers when
there is something new:

```haskell
subscriptions = \model -> [await ("after " ++ show model.version) (askTo server api.after model.version) Changed]
```

It starts when its name is there and stops when it is not, so each version is waited for once. With it,
what one person changes in the shop is seen by the others at once.

## Trying a page, without a browser

`Vef.Test` opens a page in a test and uses it as a person does, by the roles and the names of what is
in it. Commands run, and a function answers what the page asks a server:

```haskell
addsANote :: Property
addsANote = ioProperty $ do
  answering $ \method url _ -> pure (if method == "GET" then ok [milk] else ok bread)
  s <- open notes "/"
  write s (field "Title") "Bread"
  click s (button "Add")
  page <- shown s
  pure (texts (role "listitem") page === ["Milk", "Bread"])
```

It takes milliseconds, so an agent can try the whole page after each change. What is not found is an
error that says what the page has. [`AGENTS.md`](https://github.com/Ragnagrok/vef/blob/main/AGENTS.md)
is what an agent needs to write a page: a whole program, its test, and where Hago is not Haskell.

## What there is

| Module | |
| --- | --- |
| `Vef` | `page`, `pageWith`, `pages`, commands and subscriptions |
| `Vef.Html`, `Vef.Svg` | the elements, their attributes and their events |
| `Vef.Event`, `Vef.File` | what an event says, and the files a user gives |
| `Vef.Server` | a page made by its server, or that runs there |
| `Vef.Test` | a page driven in a test, without a browser |
| `Vef.Http` | a server asked for text or JSON, read with `deriving (FromJson)`, and `ask` for a call of its own |
| `Vef.WebGL`, `Vef.Vector` | triangles, shaders and textures, and the matrices that move them |
| `Vef.Playground` | pictures, animations and games with nothing to know of web pages |
| `Vef.Tree` | how a page changes, as pure functions |

## How it works

`view` gives a value, and `diff` compares it with the last one and gives the list of changes, which
is a value too. So the part of Vef where mistakes hide is tested with no browser: that the changes
from any page to any other, once made, give the other.

Those changes go to the browser all at once, written as numbers that a small script reads, since to
cross from WebAssembly to the page takes longer than most of them. In a table of a thousand rows
that made Vef two to six times faster, and about as fast as React at most things.

Nor are the functions of the view given to the browser. The page listens to each kind of event in
one place; when one comes, the position of its element finds the function in the last view.

## Using it

Vef is a Hago package, so Go's tools bring it. It needs `hago` and Go:

```sh
go mod init example.com/counter
go get github.com/Ragnagrok/vef
go run github.com/Ragnagrok/vef/cmd/vef serve .
```

The last line builds the program in this directory, `Main.hgo`, and shows it at
`http://localhost:8080`. With `web` in place of `serve` it leaves the page in a directory, to put
on any server.

Each page carries Go's runtime and collector, so it is bigger than one of Elm's: some 750 KB on the
way to the browser, compressed. With [TinyGo](https://tinygo.org) installed, `-tinygo` makes it
some 130 KB, as fast, and takes a few seconds more to build:

```sh
go run github.com/Ragnagrok/vef/cmd/vef web . -tinygo
```

Once there, it starts in a few hundredths of a second.
