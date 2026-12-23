# Search

Throwaway prototype for [What does search look like?](https://github.com/MatyasMayer/Chronos/issues/62). Open `search.html` in a browser. It starts on B, closed, so the way in is the first thing to judge.

**The owner has not chosen yet.** Everything below is a proposal.

## The three variants

| | A: Page (`#v=a`) | B: Over the page (`#v=b`) | C: In Subjects (`#v=c`) |
|---|---|---|---|
| **What it is** | A page of its own, like Calendar | A panel over the page you are on | The Subjects page, which filters as you type |
| **Opens on a phone** | A fifth place in the dock, Search. Add shrinks | The green Add key splits into Find and Add | Subjects in the dock, then the field |
| **Opens on a desktop** | Search in the side rail, or Ctrl+K | "Find or add" under Add in the rail, or Ctrl+K | Subjects in the rail, or Ctrl+K |
| **Results are grouped by** | Kind, with tabs to show one kind | Nothing: one list, best first | Subject |
| **What an item is** | The heading says it | A word on the left of each row | A word on the left of each row |
| **Actions** | None | New Task, Event, Resource, Note, and Go to a page | None |
| **Before typing** | Last opened | Last opened, then the actions | All Subjects, each with its next thing |
| **On a phone the field is** | At the top | At the bottom, above the keyboard | Under the page title |
| **Extra on a desktop** | A preview beside the list | The page stays visible behind | Hits line up beside their Subject |

**Trade-offs**

- **A** is the easiest to find and has the most room for long lists. It costs a dock place, which is tight at 320 px, and you leave the page you were on.
- **B** is the quickest and keeps your place. It shows only the best 5 or 6 until you ask for all, and Find takes half of the Add key.
- **C** adds no new control and shows where things belong. It takes two taps from Today, leaves your page, and has no natural home for things without a Subject.

## Recommendation

**B, Over the page.** Search is mostly "take me to that one thing", and B does that from anywhere with one tap or Ctrl+K. It keeps the four dock places the owner already chose, and the field sits near the thumb. Creating belongs in the same place, because a name that finds nothing is often a thing to add.

If B feels too crowded with Add in it, the next best is B without actions, not A. The grouping from C is worth keeping in mind if long lists turn out to be common.

## The same in every variant

- **Kinds are words:** Subject, Task, Event, Note, File, Link, Project. No colour or icon per kind. Exam is the one exception from ADR 0003 and gets an ink block. Actions start with a verb instead, "New" or "Go to".
- **The match** is bold with a Leaf line under it. Yellow only marks the Event that is live, and brick only marks Overdue.
- **Accents and capitals don't matter:** `pruchod` finds "průchody". Every word typed must match. A match at the start of a word ranks first, and text in Notes and files only matches from the start of a word.
- **A repeating class is one result,** showing its next date, not thirteen.
- **Cancelled** Events are struck through with the word beside them, and rank last. Finished Tasks say "Done" and rank low.
- **A file hit** reads "AG1 lecture 4, slide 14" with its snippet. In B, one hit from inside a file always stays in the short list. The purple "Cut 4" tag is a note for the owner, not part of the design. The Cut 1 button hides what comes later.
- **PPTX opens at slide 1,** as decided in issue 31, so the opened item says so and repeats the slide's text. A PDF opens at its page.
- **No result** says what was searched.
- **Offline** search still covers names and Notes. The text inside files is left out, and one line says so. Files without an Offline copy, and links, say "Needs a connection". In Cut 1 so does everything under New except Note.

## Keys

| Key | A | B | C |
|---|---|---|---|
| Ctrl+K | Opens it | Opens and closes it | Goes to the field |
| Up, Down | Moves, and the preview follows | Moves | Moves |
| Enter | Opens the item | Opens the item or runs the action | Opens the item |
| Esc | Clears, then goes back | Closes | Clears, then leaves the field |

An open item closes first. On a phone nothing looks selected until an arrow key is pressed, and Enter only hides the keyboard.

## Links to each state

Add to `#v=a`, `#v=b` or `#v=c`:

- `&st=closed`, `empty`, `results` or `none`, or `&q=` with any text
- `&net=off` for offline, `&cut=1` for Cut 1
- `&theme=dark` or `light`, `&f=phone` for a phone frame, `&kb=1` for the space the iPhone keyboard takes
- `&s=today`, `cal`, `subjects` or `notes` for the page underneath
- `&shot=1` hides the prototype bar

Good things to type: `graf`, `lab`, `midterm`, `konzultace` (Cancelled), `sit`, `T9:350`, `cal` (B offers Go to Calendar).

## Questions for the owner

1. A, B or C?
2. In B, may Find take half of the Add key on the phone?
3. Should creating live in search at all, or should search only find?
4. In B on the phone, is the field at the bottom right, or should it be at the top?
5. Is one mixed list fine, or do you want the kinds kept apart as in A?
6. Should finished Tasks, Cancelled Events and past Semesters show at once, as here, or only when asked for?
7. Is "Last opened" useful before typing? It would be remembered per device.

## Known faults

- Add is not built. In A and C it only shows a message, and in B the actions say what they would open.
- The Subjects page needs a design of its own. Here it is only what C needs.
- The week behind the search is copied from the calendar prototype. Its Event blocks, its Tasks and the two weekend day labels are smaller than 44 px there too.
- An opened item is a drawer everywhere, though a Subject would open its own page.
- Ranking is a simple guess and was only tried on about 50 invented items.
- The fonts load from Google, as in the other prototypes. Without a connection the fallback fonts show.

## Checked, and not checked

A script in headless Chrome ran 936 combinations of variant, state, page, Cut, connection and theme at 320, 390 and 1280 px. It found no page errors and no sideways overflow, no text under 16 px, and a lowest contrast of 5.42:1. The dimmed page behind B was left out of the contrast check. Every target is at least 44 px apart from the week noted above.

Ctrl+K, typing, arrows, Enter, Esc, Tab inside B, and opening search by touch ran by script in all three. The mouse was not tested.

It hasn't been run on a real iPhone. The field above the keyboard in B is the riskiest part, because iOS moves fixed panels when the keyboard opens. No screen reader was tried.
