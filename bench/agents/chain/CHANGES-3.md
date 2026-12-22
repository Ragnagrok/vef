# What has to change

The tool library has more tools now, and asks for this too. All that SPEC.md says goes on holding, but for what is
said here; `server.mjs` has the new API already.

| Request | Answer |
|---|---|
| `POST /api/tools/:id/extend` | 200, the tool, with its `due` a week later; 409 if it is not lent |
| `GET /api/tools/:id/history` | 200, what happened to the tool, the newest first; 404 if there is no such tool |

An event of the history is `{"date": "2026-12-20", "what": "lent", "borrower": "Ana", "due": "2026-12-27", "note": null}`.
`what` is `lent`, `returned`, `extended`, `repair` or `repaired`. `borrower` and `due` are those of a `lent`, and
`due` is the new date of an `extended`; `note` is what is wrong, for a `repair`. What does not apply is `null`.

1. **Pages of the list.** The list shows ten tools at most, those of the page it is on. When there are more than ten,
   after the table there is the text "Page 2 of 3" and the buttons "Previous page" and "Next page", which go to the page
   before and after; on the first page "Previous page" is disabled, and on the last "Next page". The page is in the
   address as `page=2`, and the first page is not there; changing it does not add entries to the browser's history,
   as the filters. Searching, a filter or an order goes back to the first page. A page after the last shows the last.
   With ten tools or fewer there is no text of pages and no buttons. The element with role `status` goes on saying how
   many tools there are in all, as "12 tools".
2. **Extending.** The page of a tool that is lent has a button "Extend a week", after "Return". It is optimistic as
   "Return" is: the status shows the date a week later at once, before the server answers, and goes back if the server
   refuses or does not answer. An overdue tool is extended from its date, so it may still be overdue.
3. **History.** The page of a tool has, after all the rest, a level 2 heading "History" and a list with an item for each
   event, the newest first:
   - `2026-12-20: lent to Ana until 2026-12-27`
   - `2026-12-22: returned`
   - `2026-12-22: extended to 2027-01-03`
   - `2026-12-22: sent to repair: loose handle`
   - `2026-12-22: back from repair`

   With none, there is no list, and the text "Nothing yet". After the page does something to the tool, the history
   is loaded again, so it has what was done. If it cannot be loaded, the text "The history could not be loaded" takes
   its place; the rest of the page works.
