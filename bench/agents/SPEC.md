# The tool library

A page for the people who run a tool library: what tools there are, and who has them. It is a
single-page application. Its server is already there: `node server.mjs OUT` serves the built files
in OUT at http://localhost:4000, answers the API, and gives `index.html` at every other address
without a dot, so that the page can be loaded at any of its addresses.

## The API

All of it is JSON. A tool is

```json
{"id": 3, "name": "Drill", "category": "power", "borrower": "Ana", "due": "2026-12-24"}
```

`category` is `hand`, `power` or `garden`. `borrower` and `due` are both `null` when the tool is in the
library. Dates are `YYYY-MM-DD`.

| Request | Answer |
|---|---|
| `GET /api/tools` | 200, all the tools |
| `POST /api/tools` `{name, category}` | 201, the tool; 422 if the name is empty or is taken |
| `POST /api/tools/:id/lend` `{borrower, due}` | 200, the tool; 409 if it is lent already |
| `POST /api/tools/:id/return` | 200, the tool; 409 if it was not lent |
| `DELETE /api/tools/:id` | 204; 409 if it is lent |

Every error has the body `{"error": "a sentence for the person"}`. Any request can also fail with a 500,
or get no answer.

## The pages

Every page has a `nav` with links "Tools" (`/`) and "Add a tool" (`/new`); the one of the page that is
shown has `aria-current="page"`. Links change the address without loading the page again, and the
browser's back and forward buttons work.

While the tools are loading there is an element with role `status` that says "Loading…". If loading
fails there is one with role `alert` that says "The tools could not be loaded", and a button "Try again",
which loads them again.

### `/`, the list

- Title of the document and level 1 heading: "Tools".
- A table with the columns "Name", "Category" and "Status", and a row for each tool. The name is a link
  to the tool's page. The category is shown as "Hand tools", "Power tools" or "Garden". The status is
  "Available", or "Lent to Ana until 2026-12-24", or, if the date is before today, "Overdue: Ana, since
  2026-12-24". Today is that of the user's computer, in its own time zone.
- A search field labelled "Search", which leaves the tools whose name or borrower contains the text, in
  any case and ignoring spaces at its ends.
- A select labelled "Category" with the options "All", "Hand tools", "Power tools" and "Garden".
- A checkbox labelled "Only available".
- The three are in the address, as `/?q=drill&category=power&available=1`; what is not set is not
  there. Loading that address gives the same list. Changing them does not add entries to the browser's
  history.
- An element with role `status` says how many tools are shown: "3 tools", "1 tool", or "No tools match"
  when there are none.
- The headers "Name" and "Category" hold a button each, which sorts by that column; pressing it again
  reverses the order. The `th` of the column that sorts has `aria-sort` `ascending` or `descending`, and
  the others do not have it. At first the list is sorted by name, ascending. The order ignores case.
  Within a category the tools go by name, ascending.

### `/tools/3`, a tool

- Title and level 1 heading: the tool's name. Its category and its status, as in the list.
- If it is available, a form to lend it: a field labelled "Borrower", a date field (`type="date"`) labelled
  "Due date", and a button "Lend".
  - "Borrower" cannot be empty or only spaces: "Say who borrows it". "Due date" cannot be empty: "Say when
    it is due"; nor before today: "The date is in the past". The problems are said when the form is sent,
    all at once, each next to its field: the field has `aria-invalid="true"` and an `aria-describedby`
    that is the id of the element with the message. The focus goes to the first field that is wrong. A
    form with problems sends nothing to the server.
  - When it is lent, the page shows its new status.
- If it is lent, a button "Return". It is optimistic: the status is "Available" at once, before the server
  answers. If the server refuses or does not answer, the tool goes back to how it was.
- A button "Delete". It opens a dialog (role `dialog`, with the accessible name "Delete Drill?") with the
  buttons "Delete it" and "Cancel". The focus goes to "Cancel" when it opens. "Cancel" and the Escape key
  close it, and the focus goes back to "Delete". "Delete it" deletes the tool and goes to the list.
- If the server refuses or does not answer any of these, an element with role `alert` says why: the
  server's `error`, or "The server does not answer" if there is none. What was written in the form stays.
  The alert goes away with the next thing that is done.
- If there is no tool with that id, the title and the heading are "Not found". The same at any address that
  is none of these.

### `/new`, a new tool

- Title and heading: "Add a tool". A field "Name", a select "Category" with the three categories ("Hand
  tools" at first) and a button "Add".
- An empty name is not sent: "Give it a name", as in the other form. When it is added, the page goes to the
  new tool's page. An error is said as above, with what was written still there.

### Everywhere

- While something is being sent, the button that sent it is disabled, so it cannot be sent twice.
- It can be used with the keyboard, and with a screen reader: every field has a label, and so on.
- How it looks is not judged, but it has to be readable on a phone.
