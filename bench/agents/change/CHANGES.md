# What has to change

The page of SPEC.md is built, and works. The tool library asks for this too. All that SPEC.md says goes on
holding, but for what is said here; `server.mjs` has the new API already. A tool has one more field, `repair`:
`null`, or what is wrong with it.

| Request | Answer |
|---|---|
| `PATCH /api/tools/:id` `{name}` | 200, the tool; 422 if the name is empty or another tool has it |
| `POST /api/tools/:id/repair` `{note}` | 200, the tool, with `repair` the note; 409 if it is lent or in repair |
| `POST /api/tools/:id/repaired` | 200, the tool, with `repair` `null`; 409 if it was not in repair |
| `POST /api/tools/:id/restore` | 200, the tool, which was deleted; 404 if it was not |

`POST /api/tools/:id/lend` also gives 409 for a tool in repair.

1. **Another category,** `kitchen`, said "Kitchen", after "Garden" wherever there are categories.
2. **Repairs.** The status of a tool in repair is "In repair: " and what is wrong, as "In repair: loose handle",
   in the list and on its page; it is not available. The page of an available tool has, after the form to lend it, a
   form with a field labelled "What is wrong" and a button "Send to repair"; empty or only spaces is "Say what is
   wrong", as the other problems of forms. The page of one in repair has no forms, but a button "Back from repair",
   which is optimistic as "Return" is.
3. **Renaming.** The page of a tool has a button "Rename". It shows, in its place, a field labelled "New name"
   with the name in it and the focus, and the buttons "Save" and "Cancel"; Enter saves. Saved, the heading, the title
   and the list have the new name, and the field goes away. An empty name is "Give it a name", as in `/new`. One
   that is the same is not sent: the field just goes away. If the server refuses, its reason is said as the others, and the
   field stays with what was written. "Cancel" and Escape put it away. The focus goes back to "Rename" whenever the
   field goes away.
4. **People.** A page `/people`, titled "People", with a link in the `nav`, after "Add a tool". A table with the columns
   "Name", "Tools" and "Overdue": a row for each person who has tools, how many, and how many of them are overdue.
   Those with more tools go first, and then by name, ignoring case. Two borrowers whose names differ only in case
   are one person, with the name as the tool with the lowest id has it. The name is a link to the list with that person
   searched for. With nobody, there is no table, and an element with role `status` says "Nobody has a tool".
5. **What is overdue.** The list has a checkbox "Only overdue", after "Only available", in the address as `overdue=1`.
   When some tool is overdue, whatever the filters, the list has a link that says how many, "1 overdue" or
   "2 overdue", to `/?overdue=1`.
6. **Undoing a deletion.** After a tool is deleted the list shows an element with role `status` that says "Drill was
   deleted" and a button "Undo", which brings it back, at once in the list once the server answers, and goes away. It
   also goes away when another page is shown. If the server refuses or does not answer, it is said as the others.
