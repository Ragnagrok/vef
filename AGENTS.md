# Vef, for who writes a page with it

Vef makes web pages in Hago, in Elm's style. Hago looks like Haskell and is strict, as Go is. This
page is what an agent needs to write one that compiles at the first try; the rest is in the
modules, which say how each function is used: `Vef.hgo` (programs, commands, subscriptions),
`Vef/Html.hgo` (elements, attributes, events), `Vef/Url.hgo` (addresses), `Vef/Http.hgo` (asking a
server), `Vef/Event.hgo`, `Vef/Test.hgo` (a page driven in a test). Read the one you need before you
guess a name.

## The commands

```sh
hago check Main.hgo      # types, in a tenth of a second: run it after each change
hago test                # the properties of the files named SomethingTest.hgo
hago fmt Main.hgo        # lays the code out
go run github.com/Ragnagrok/vef/cmd/vef web . -base / -o out   # builds the page into out/
```

An error says the place, what is wrong, and often what to write instead. Believe its hint.

## What is not as in Haskell

- **A `String` is not a list.** Take it with `Data.String` (`import qualified Data.String as S`):
  `S.strip`, `S.toLower`, `S.isInfixOf`, `S.splitOn`, `S.length`. `++`, `==`, `show`, `words`, `lines`
  and `unwords` are in the Prelude. `unpack` and `pack` go to `[Char]` and back.
- **Imports are few, as in Haskell:** `sortOn`, `sortBy`, `nub`, `partition` and `intercalate` are in
  `Data.List`; `isJust`, `mapMaybe` and `catMaybes` in `Data.Maybe`; `when` and `unless` in
  `Control.Monad`. An error for one that is missing says the import to write.
- **What may not be there is a `Maybe`:** `head`, `last`, `(!!)`, `lookup`, `maximum` and `read`.
  `fromMaybe` and `find` are in the Prelude too.
- **A field is read with a dot,** `model.name`, and is not a function: `map (.name) people`. Fields of
  several records may have the same name. A record is changed with `model {name = "Ana"}`, and
  `model {name}` is `model {name = name}`.
- **A `case` has every constructor,** or it does not compile. `\case` is there.
- **Everything is computed where it is bound,** but for what has the type `Lazy a`, as the tail of a
  list. There is nothing to add for it, but `fromMaybe (error "none") x` fails always, since an argument
  is computed before the call: write the `case`.
- `div`, `span` and `for_` are in the Prelude too: a page says `import Prelude hiding (div, for_, span)`.
- No `Data.Text`, no `mtl` to install: what there is, is in the library, with Hago.
- No `forall` inside a type. No type families. No Template Haskell.

## A program

It is a model, a type for what can happen, `update`, which says the next model and what to do, and
`view`. Both are pure. `pages` is for one with addresses, which is most of them:

```haskell
module Main where

import Data.Json (FromJson, ToJson)
import qualified Data.String as S
import Prelude hiding (div, for_, span)
import Vef
import Vef.Html
import Vef.Http (Error (..), getJson, postJson)
import Vef.Url

main :: IO ()
main = pages notes

data Note = Note {id :: Int, title :: String, pinned :: Bool}
  deriving (Eq, Show, ToJson, FromJson)

newtype New = New {title :: String}
  deriving (ToJson)

data Route = All | One Int
  deriving (Eq, Show)

to :: Route -> Url
to = \case
  All -> at []
  One n -> at ["notes", show n]

from :: Url -> Maybe Route
from url = case url.path of
  [] -> Just All
  ["notes", n] -> One <$> read n
  _ -> Nothing

-- What the server was asked for, which may not be here yet.
data Loading a = Waiting | Failed String | Here a

data Model = Model
  { route :: Maybe Route
  , notes :: Loading [Note]
  , search :: String -- kept in the address: /?q=milk
  , typed :: String
  , wrong :: Maybe String
  }

data Msg
  = Moved Url
  | Got (Either Error [Note])
  | Again
  | Search String
  | Typed String
  | Add
  | Added (Either Error Note)

notes :: Pages Model Msg
notes = Pages {start, update, subscriptions = \_ -> [], title, view, moved = Moved}

start :: Url -> (Model, [Cmd Msg])
start url = (Model {route = from url, notes = Waiting, search = param "q" url, typed = "", wrong = Nothing}, [load])

load :: Cmd Msg
load = perform (Got <$> getJson "/api/notes")

update :: Msg -> Model -> (Model, [Cmd Msg])
update msg model = case msg of
  Moved url -> (model {route = from url, search = param "q" url}, [])
  Got (Left e) -> (model {notes = Failed (said e)}, [])
  Got (Right ns) -> (model {notes = Here ns}, [])
  Again -> (model {notes = Waiting}, [load])
  -- instead of the address there is, so that back does not go letter by letter
  Search s -> (model {search = s}, [goToInstead (at [] |> withParam "q" s)])
  Typed s -> (model {typed = s}, [])
  Add
    | S.strip model.typed == "" -> (model {wrong = Just "A note needs a title"}, [focus "title"])
    | otherwise -> (model {wrong = Nothing}, [perform (Added <$> postJson "/api/notes" New {title = model.typed})])
  Added (Left e) -> (model {wrong = Just (said e)}, [focus "title"])
  Added (Right n) -> (model {notes = add n model.notes, typed = ""}, [goTo (to (One n.id))])
  where
    add n = \case
      Here ns -> Here (ns ++ [n])
      other -> other

said :: Error -> String
said = \case
  NoAnswer _ -> "The server does not answer"
  BadStatus status _ -> "The server refused it (" ++ show status ++ ")"
  BadBody _ -> "The server answered something else"

title :: Model -> String
title model = case (model.route, model.notes) of
  (Just (One n), Here ns) | Just note <- find (\x -> x.id == n) ns -> note.title
  _ -> "Notes"

view :: Model -> Html Msg
view model =
  main_ []
    [ nav [] [link (to All) [aria "current" "page" | model.route == Just All] [text "All notes"]]
    , case model.notes of
        Waiting -> p [role "status"] [text "Loading…"]
        Failed why -> div [role "alert"] [text why, button [type_ "button", onClick Again] [text "Try again"]]
        Here ns -> case model.route of
          Just All -> viewAll model ns
          Just (One n) -> maybe nowhere viewOne (find (\x -> x.id == n) ns)
          Nothing -> nowhere
    ]
  where nowhere = h1 [] [text "Not found"]

viewAll :: Model -> [Note] -> Html Msg
viewAll model ns =
  div []
    [ h1 [] [text "Notes"]
    , label [for_ "search"] [text "Search"]
    , input [id_ "search", type_ "search", value model.search, onInput Search] []
    , ul [] [li [keyed (show n.id)] [link (to (One n.id)) [] [text n.title]] | n <- ns, S.isInfixOf (S.toLower model.search) (S.toLower n.title)]
    , form [onSubmit Add]
        ([ label [for_ "title"] [text "Title"]
         , input ([id_ "title", value model.typed, onInput Typed] ++ [a | Just _ <- [model.wrong], a <- [aria "invalid" "true", aria "describedby" "wrong"]]) []
         ]
           ++ [p [id_ "wrong", role "alert"] [text why] | Just why <- [model.wrong]]
           ++ [button [type_ "submit"] [text "Add"]])
    ]

viewOne :: Note -> Html Msg
viewOne n = div [] [h1 [] [text n.title], p [] [text (if n.pinned then "Pinned" else "Not pinned")]]
```

- **A command is any `IO`,** given to `perform` with what makes a message of its result. It runs on a
  thread of its own, so it may wait: `threadDelay`, and `timeout` (`System.Timeout`).
- **What is only there sometimes** is a list with a condition: `[p [] [text why] | Just why <- [wrong]]`.
- **A field has what the view says,** so one with `value` needs its `onInput`. A `select` takes `value`,
  with `onInput`, and each `option` its own.
- A form that says itself what is wrong has `novalidate True`: a browser does not send one with a `required`
  field that is empty, or a `type_ "email"` with no @, and `onSubmit` hears nothing.
- `onSubmit` goes on the `form`; the button says `type_ "submit"`, and the others `type_ "button"`.
- What another person changes is waited for with `await`, a subscription, and not with a command.
- A message carries what was written, `Wrote field text`, and not a whole model made in the view, which may be
  of before the last message. An answer carries what was asked, if that can change before it comes.
- `link` is for the program's own addresses, which do not load the page again; `a` with `href` for the
  others. `goTo` is a link from `update`, and `goToInstead` one that the browser's button skips.
- `Moved` comes for every change of address, those of `goToInstead` too, and before what the user does
  next, so what is kept in the address can be read from it, as `search` is here.
- `Vef.Http` has `get`, `post`, `delete` and `request` for any other method. A `BadStatus` has the body of the
  answer, which may be JSON with the reason, or not: `decode` it, and say something when it is not.
- `focus "id"` gives the focus to an element, once the page is as the new model says.
- `onKeyDown` (a subscription) hears every key; `on "keydown"` (an attribute) those of an element.
  What to take of an event is in `Vef.Event`: `Vef.Event.key`.
- A date is `Data.Time`: `local <$> getCurrentTime`, `format "2006-01-02"` (Go's way of writing one).
  `update` cannot ask what day it is: ask with a command at the start, and keep it in the model.

## The test

A test opens the page and uses it as a person does, by the roles and the names of what is in it. It
needs no browser, and takes milliseconds. Put it in `PageTest.hgo`, with the program in a module of its
own (`Page.hgo`), since a test cannot import `Main`:

```haskell
module PageTest (addsANote) where

import Page
import Test.QuickCheck
import Vef.Test

addsANote :: Property
addsANote = ioProperty $ do
  answering $ \method url _ -> pure $ case (method, url) of
    ("GET", "/api/notes") -> ok [Note {id = 1, title = "Milk", pinned = False}]
    ("POST", "/api/notes") -> ok Note {id = 2, title = "Bread", pinned = False}
    _ -> answer 404 ""
  s <- open notes "/"
  click s (button "Add")
  empty <- textOf alert <$> shown s
  write s (field "Title") "Bread"
  click s (button "Add")
  page <- shown s
  address <- addressOf s
  pure $ empty === "A note needs a title"
    .&&. address === "/notes/2"
    .&&. texts (role "heading") page === ["Bread"]
```

`write` leaves a field with a text, `pick` chooses the option of a select, `press` is a key; `valueOf`,
`isChecked`, `attributeOf "aria-invalid"`, `titleOf s`, `addressOf s` and `focusOf s` (an id) say how the page is.
What is not found is an error that says what the page has. `asText page` is all its text.
