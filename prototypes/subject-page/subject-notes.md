# Subject page

Throwaway prototype for [What does a Subject page look like?](https://github.com/MatyasMayer/Chronos/issues/13). Open `subject.html` in a browser. It starts on the chosen variant, `#r` Cards.

## The verdict

The owner chose Tabs with an Overview, a side panel, and each Overview block on its own card.

- **Head:** the Subject's code leads, with its name beside it and one status line under it. Nothing else sits above the tabs.
- **Tabs:** Overview, Tasks, Events, Resources, Notes, Projects. Each tab after Overview shows one kind as a plain list.
- **Overview:** one card per kind, with a link to that kind's tab. It shows the three nearest Tasks, the live or next Event, the next one-off Event, the two newest Resources, the newest Note, and the Projects.
- **Side panel:** About (a line of the owner's own), Links, and the Semester line. On a desktop it stays on the right on every tab. On a phone it closes the Overview tab and doesn't appear on the others.
- **Items** open in a drawer, so the page stays where it was.
- **Self-study:** a Subject with only a name shows no Semester line and no Links, and offers to add the About line and a first item.

## How it got here

| Round | Tried | What the owner said |
|---|---|---|
| 1 | `#a` One scroll, `#b` Tabs, `#c` Semester line, `#d` Page | B points the right way; the others look too much like Today |
| 2 | `#e` Menu, `#f` Thumb tabs, `#g` Columns | Thumb tabs was closest, but the eye had nowhere to land |
| 3 | `#h` Cards, `#i` Lead, `#j` Shapes | Asked to see B again, and preferred it |
| 4 | `#k` Overview, `#l` Semester, `#m` About, `#n` all three | Liked all three, but they piled up above the tabs |
| 5 | `#o` In place, `#p` Side panel, `#q` Tiles | Side panel, but headings alone did not separate the blocks |
| 6 | `#r` Cards, `#s` Rules, `#t` Bars, `#u` Side labels | Cards |

Every variant stays reachable by its hash, and `-live`, `-free` or `-new` picks the state.

## What the build has to carry over

- **One new surface.** Cards use `--card`, `#FFFFFF` in Light and `#141C18` in Black, with a 1 px `--line` edge. ADR 0003 doesn't list it. Its contrast is under Measured contrast.
- **Exam stays an ink block** inside its card. Yellow still means live now, and brick still has its word and icon.
- **The phone's tab strip scrolls.** Six tabs don't fit at 390 px, so the strip keeps the selected tab in view.

## Still open

- **The About line has no place in the domain model yet.** A Subject has no free text of its own.
- **Links in the panel.** Moodle and Course pages are link Resources here, and nothing yet says how a link gets picked for the panel.
- **Projects** arrive in Cut 2, so Cut 1 has no Projects card or tab.
- **The Semester line** shows the next one-off Event. Which one it shows when there are several is undecided.

## Measured contrast

Computed styles in headless Chrome on 2026-12-23, at three points per text, at 390 and 1440 px in both themes. It covered the Cards variant in its live, free and new states, and every tab: 1,700 texts, of which 46 couldn't be sampled. The lowest text pairs:

| Theme | Lowest | Where |
|---|---|---|
| Light | 5.88:1 | "Yesterday", brick on paper |
| Black | 5.42:1 | White on the brick Overdue flag |

All text passes 4.5:1. Hover, focus and pressed states weren't measured.

The card itself, calculated from the tokens:

| Pair | Light | Black |
|---|---|---|
| Muted text on the card | 7.59 | 8.26 |
| Overdue text on the card | 6.63 | 8.41 |
| Tick box edge on the card | 7.64 | 5.11 |
| Card against the page | 1.13 | 1.21 |
| Card edge against the page | 1.28 | 1.40 |

The card and its edge are faint in both themes, so the headings and spacing have to carry the separation too.

## Checked, and not checked

Rendered in headless Chrome at 390 and 1440 px, in Black and Light. Opening an item, the Add menu, tab changes and the New state ran by script. Sample items are invented. It hasn't been run on a real iPhone.
