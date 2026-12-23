# Can BlockNote take the Yellow Now identity?

Research for the issue "Can BlockNote take the Yellow Now identity?" (#53), which feeds the decision "Which editor and UI kit?" (#26). Built and measured on 2026-12-23 with BlockNote 0.59.0 (released 2026-12-22) and `@blocknote/shadcn` 0.59.0. Everything under **Observed** was run in the spike in this folder. Everything under **Docs and changelogs** was read, not run.

## Answer

**Yes. BlockNote with `@blocknote/shadcn` can take the Yellow Now identity, and the recommendation is BlockNote, not Tiptap 3.** The four parts (slash menu, side menu, formatting toolbar, insert button) now read as Chronos in Black and Light at 390 and 1280 px: Barlow and Barlow Condensed, 6 px corners, paper and pure-black grounds, the Leaf green plate for the selected row and the insert button, no yellow and no stray colours. It took about 150 lines of CSS and about 100 lines of TypeScript, and no fork.

Two things make this "yes, with care" instead of a plain yes:

1. **The `--bn-*` CSS variables are not stable across minor releases.** Between 0.56.0 and 0.59.0 the published stylesheet went from 55 to 277 distinct `--bn-*` names, and 41 of the 55 old names are gone (every `--bn-colors-*`, `--bn-border-radius-*` and `--bn-colors-highlights-*`). A theme written against 0.56 would have silently done nothing on 0.59. The 0.58.0 release notes list "CSS variables cleanup" and tell customisers to "review the updated theme variables". Pin the exact version and treat upgrades as a visual-review task.
2. **Parts of the shadcn skin can only be restyled with selectors that match Tailwind utility classes** (details below). Those lines are the ones a minor release can break. There are few of them, and each has a clean escape hatch.

The iPhone checks from "Smoke-test a home-screen PWA on the real iPhone" (#20) mostly cannot be answered without the phone. See Question 5 and "Still needs a real iPhone".

## What was built

A throwaway Vite + React 19 + Tailwind 4 app (source in `research/blocknote-identity/spike/`, not part of Chronos) with one Note on screen:

- `@blocknote/core`, `@blocknote/react` and `@blocknote/shadcn` pinned to 0.59.0. Exact versions of everything else are in `spike/package.json`.
- The design tokens from the `:root` and `:root[data-dark]` blocks of `prototypes/calendar-dashboard/calendar.html` (paper `#F0F2EC`, ink `#101A14`, plate `#00612E`, chalk `#F2F5EE`, black `#000`, the 6 px corner, Barlow for text and Barlow Condensed for signage), mapped onto the shadcn variables.
- A custom inline content type `itemRef` (a link to another item: an Event, Task or Resource), inserted from `@` or `[[`.
- A visible "Insert" button on mobile that opens the slash menu.
- `puppeteer-core` driving the installed headless Chrome: 390x844 at 2x with touch emulation, and 1280x800. The dev server, the preview server and the browser were stopped afterwards.

Screenshots (JPEG, composited from the raw captures by `spike/scripts/comp.mjs`; the capture script is `spike/scripts/shoot.mjs`):

| | Black | Light |
|---|---|---|
| 1280 px | `black-1280.jpg` | `light-1280.jpg` |
| 390 px | `black-390.jpg` | `light-390.jpg` |
| drag handle menu, 1280 px | `handle-menus.jpg` (both themes) | |

Each composite shows the slash menu, the side menu (`+` and drag handle at 1280; drag handle and the Insert button at 390), the formatting toolbar and the `@` item-link menu. At 390 px the toolbar panel is the mobile toolbar, pinned where the keyboard would sit (see the caveat under the iPhone section).

## Question 1: can the four parts take the identity?

### Observed

| Part | Barlow | 6 px corners | Paper and black grounds | Plate | How |
|---|---|---|---|---|---|
| Slash menu | yes | yes | yes | selected row is Leaf green with chalk text | shadcn variables plus about 12 CSS rules |
| Side menu (`+`, drag handle, handle menu) | yes | yes | yes | n/a (muted icons) | shadcn variables plus 3 CSS rules, and our own `SideMenu` children |
| Formatting toolbar | yes | yes | yes | selected state is green through `--accent` | shadcn variables plus 3 CSS rules |
| Insert (+) button | yes (Barlow Condensed) | yes | yes | yes, a green plate button | our own button, not the one BlockNote ships; see Question 3 |

Four things needed more than a variable swap:

- **The editor surface.** By default it sits on a grey card (`--bn-background-color-editor`) with Inter headings at 3em. Setting `--bn-background-color-editor: transparent` and `--bn-font-family-default`, setting the `--level` custom property that BlockNote exposes for heading size, and putting headings in Barlow Condensed fixed it. Heading line-height needed an explicit rule.
- **Selected and hovered rows.** In the shadcn build these are Tailwind classes (`aria-selected:bg-accent`, `hover:bg-accent`), so the only handle is the shadcn variable `--accent`. I set `--accent` to the plate and `--accent-foreground` to chalk. This also paints hover in dropdowns green. Acceptable, and arguably on-brand, but one variable does two jobs.
- **Touch target size.** Defaults are about 36 px rows and 36 px toolbar buttons. I set 44 px menu rows and 40 px toolbar buttons at 700 px wide and below. At 44 px the toolbar overflowed 390 px. It now clips and is meant to scroll, but I did not confirm that it scrolls by touch.
- **Colour.** The default toolbar and drag handle menu offer nine text and background colours (blue, purple, pink and so on). ADR 0003 says colour carries meaning and nothing else does the same job, so these should not exist. Removing `textColor` and `backgroundColor` from `styleSpecs` removed the toolbar colour button. Giving the drag handle a menu with only `RemoveBlockItem` removed the "Colors" submenu. Both used public API.

Smaller surprises, all fixed in the spike unless noted:

- Native checkboxes were blue. `accent-color` fixes the colour. They are still native rounded boxes, not the square tick boxes from ADR 0003. Matching those exactly would need our own checklist block.
- Links were browser blue and purple, because the shadcn stylesheet sets `color: revert` on `.bn-editor a`. A more specific rule fixed it.
- Text selection was browser blue. `::selection` fixes it. I used green, not yellow, because yellow means live now.
- **Not fixed:** the suggestion menu is not clamped to the viewport on a phone. At 390 px the stock slash menu touches the right screen edge, and forcing its width does not stop floating-ui from placing it from the caret, so a 10 px overshoot remains in the `@` menu at 390 px (the custom `@` list is narrower and fits). This needs a real-device look and probably a floating-ui `shift` option through `floatingUIOptions`.

### What a minor release could break

The spike CSS, grouped by what it hooks onto:

1. **Supported, low risk.** The shadcn semantic variables (`--background`, `--popover`, `--accent`, `--radius` and so on) and the `@source` and `@theme inline` setup from the BlockNote shadcn page. These are the shadcn contract. The BlockNote docs say the defaults match the shadcn Neutral theme and that you change them to suit the app.
2. **Documented but demonstrably churning.** The `--bn-*` variables on `.bn-root[data-color-scheme]`. Named in the docs and renamed wholesale between 0.56 and 0.59 (see Answer). About 25 of them are set in the spike.
3. **Undocumented selectors on BlockNote class names** (`.bn-suggestion-menu-item`, `.bn-toolbar`, `.bn-side-menu-button`, `.bn-block-content[data-content-type=heading]`, `.bn-mobile-formatting-toolbar`). Plausibly stable, but the `bn-` classes are not a published API. About 20 rules.
4. **Fragile: selectors that match Tailwind utility classes inside `@blocknote/shadcn`** (`span.text-base` and `span.text-xs.block` for menu title and subtitle sizes, and a doubled `.bn-side-menu-button.bn-side-menu-button` to beat `text-gray-400`). The package source hardcodes those classes, so a restyle of the package breaks them silently. Three rules, all cosmetic (font sizes and one icon colour).
5. **`[data-slot=...]` attributes** from shadcn components (five rules, for dropdown and select). Stable by shadcn convention.

### What can be replaced through public API instead of CSS

Observed in the spike, and type-checked:

- **`SuggestionMenuController` takes `suggestionMenuComponent` and `onItemClick`.** I used it for the `@` and `[[` lists: a plain `div` of buttons, about 20 lines of component and 10 of CSS, with no shadcn classes at all. This is the cleanest route, and what I would use for the slash menu too if the CSS above proved brittle.
- **`SideMenuController`, `SideMenu`, `AddBlockButton`, `DragHandleButton`, `DragHandleMenu` and `RemoveBlockItem`** are exported and composable. `BlockNoteView` also renders a default side menu unless you pass `sideMenu={false}`. My first attempt rendered two, one on top of the other, and only a stray half-hidden `+` at the screen edge gave it away.
- **`styleSpecs`** to drop styles.

From the docs, not exercised: `shadCNComponents` lets you pass your own shadcn `Badge`, `Button`, `Card`, `DropdownMenu`, `Input`, `Label`, `Popover`, `Select`, `Tabs`, `Toggle` and `Tooltip`. The docs add that your components "should not use Portals" for DropdownMenu, Popover and Select. The slash menu panel, its rows and the toolbar frame are **not** on that list. In the package source they are hardcoded Tailwind class strings (`src/suggestionMenu`, `src/toolbar`). So passing your own shadcn `Button` does not restyle the slash menu. Replacing those means the `suggestionMenuComponent` route, or the lower-level `components` context from `@blocknote/react`, which I did not try.

### What needs forking

Nothing in the spike.

## Question 2: shadcn/ui on Base UI or Radix?

**Base UI. No Radix.** Observed: `npm ls --all` on the installed tree finds nothing matching `radix`. `@blocknote/shadcn@0.59.0` declares `@base-ui/react ^1.6.0` (resolved to 1.10.0), `class-variance-authority`, `clsx`, `tailwind-merge` and `lucide-react` as dependencies, and its source imports `@base-ui/react/{button,menu,popover,select,tabs,avatar,input,merge-props,use-render}`. It needs Tailwind 4 as a peer dependency (`^4.1.12`) and an `@source` line so that Tailwind scans the package.

That matches the tooling chosen in "Which UI tooling makes a polished, native-feeling web app?" (#9): shadcn/ui on Base UI. If the Chronos components are shadcn on Base UI, `shadCNComponents` can hand BlockNote the same `Button`, `Popover` and so on.

## Question 3: item link and visible insert button with public APIs?

### Item link: yes

Observed. A custom inline content type is a normal `createReactInlineContentSpec` (`type: "itemRef"`, props `kind`, `id`, `title`, `content: "none"`), added through `BlockNoteSchema.create({ inlineContentSpecs })`. It renders as a chip with the kind as a word (`EVENT`, `TASK`), in line with ADR 0003, where an Event kind is a word beside its room and not a colour.

- Both triggers work: **`@`** and **`[[`**. `[[` is a two-character trigger. the BlockNote source uses `triggerCharacter.length`, and the spike confirmed it. Typing `See [[Calc` then Enter, and `and @Hand` then Enter, gave the document `text, itemRef, text, itemRef, text` in both the 1280 and 390 px runs (`spike/scripts/verify.mjs`).
- The typed trigger text is removed when an item is picked, and a trailing space is inserted.
- The chip round-trips to Markdown as `[eventCalculus lecture](#e1)`. The kind word is concatenated into the link text, so a Markdown export would need a custom serialiser. Not a blocker if Notes are stored as documents rather than Markdown.
- The candidate list comes from any async function, so a local database query can feed it. Not tested against a real database.
- **Not checked:** `@` opens anywhere in a paragraph, including after a letter (`a@b`). The controller has a `shouldOpen` option that may restrict it to after whitespace. I did not test it.

### Visible insert (+) button: yes

Observed. The BlockNote `+` (`AddBlockButton`) lives in the hover side menu and is not a good mobile control. The spike renders its own fixed-position "Insert" button (plate green, 56 px high) that calls `editor.focus()` and then `editor.getExtension(SuggestionMenu).openSuggestionMenu("/")`, which is public extension API. Clicking it opened the slash menu at 1280 and 390 px. The button calls `preventDefault` on pointer down so that it should not blur the editor and drop the keyboard. **That part is untested on iOS.**

At 700 px and below the spike drops the BlockNote `+` from the side menu and keeps only the drag handle, so the Insert button is the one insert control. The editor then needs a 28 px left gutter so that the handle is not clipped at the screen edge.

## Question 4: weight and licences

### Weight (observed: `vite build`, gzip level 9, `spike/scripts/measure.mjs`)

The spike loads one JS chunk and one CSS file. The locale chunks are lazy and none loaded.

| | gzipped |
|---|---|
| Spike JS: React 19, BlockNote core and react, the shadcn skin, Base UI, floating-ui, icons, ProseMirror, the default blocks and the English dictionary | **423.5 kB** (Vite reports 428.6 kB) |
| Spike CSS: BlockNote, the shadcn skin and the Tailwind utilities used | **25.3 kB** (Vite reports 25.5 kB) |
| Barlow and Barlow Condensed, 4 files, Latin subset, woff2 | 89 kB (already compressed) |
| Reference: React 19 and ReactDOM alone, same Vite settings | 68 kB |
| Reference: Tiptap 3.35.3 `StarterKit`, task list, mention, drag handle and bubble menu, with React and no UI of our own | **266 kB** |

So the BlockNote editor costs about 360 kB gzipped over React, against about 200 kB for a comparable Tiptap 3 base: roughly 160 kB more, before the Tiptap route gets its own slash menu, side menu and toolbar UI (which would claw some of that back). Both are one-off downloads cached by the service worker, and neither is small. This is not a deciding factor for a home-screen PWA with an offline cache.

I did not try to shrink the BlockNote bundle by dropping default block specs (code block, table, file and media blocks). That is the obvious first lever if size ever matters.

### Licences (observed: `spike/scripts/lic.mjs`)

Walked the production dependency closure of the three BlockNote packages plus React: **62 packages**.

- **MPL-2.0:** `@blocknote/core`, `@blocknote/react`, `@blocknote/shadcn` (3). File-level copyleft: changes to those files must be shared, and app code that only imports them is not affected.
- **MIT:** 58.
- **Apache-2.0:** `class-variance-authority` (1).
- Fonts: `@fontsource/barlow` and `@fontsource/barlow-condensed` are OFL-1.1, fine to embed in a web app.
- **Not needed and not installed:** any `@blocknote/xl-*` package. The earlier finding (`research/block-editor.md` on the `research/block-editor` branch) records that those need a GPL-3.0-compatible licence. Nothing in this spike used them. Column layout, document export and AI are the `xl-*` features.
- Tiptap reference build: the five `@tiptap/*` 3.35.3 packages I checked (`react`, `starter-kit`, `extension-mention`, `extension-drag-handle-react`, `suggestion`) are MIT.

## Question 5: which iPhone problems from #20 are fixed?

Tested in #20 on 0.56 on the iPhone 14. I cannot test on a phone. Headless desktop Chrome with touch emulation is not iOS Safari, so "observed" below only means observed in that emulation.

### Typing `/` did not open the slash menu from the iOS keyboard

- **Observed:** typing `/` in the spike opened the menu in desktop Chrome with a hardware keyboard. That says nothing about the iOS software keyboard.
- **Changelogs:** I found no BlockNote issue that matches the plain Latin-keyboard symptom. The closest are [#3376](https://github.com/TypeCellOS/BlockNote/issues/3376) (a trigger character typed during IME composition on the iOS Japanese Kana keyboard was inserted twice and the composition stuck; closed 2026-12-22, and the 0.59.0 notes list "Keep the IME composition when it types a suggestion menu trigger") and [#3377](https://github.com/TypeCellOS/BlockNote/issues/3377) (the menu closes while typing with an IME; still open). The 0.57.0 notes also list "Fast typing no longer breaks suggestion menus" ([#3249](https://github.com/TypeCellOS/BlockNote/pull/3249)).
- **Verdict: unknown whether fixed.** The visible Insert button is needed regardless, as #26 already says, and it is built.

### Custom React blocks freezing the tab

Already fine in #20 on 0.56. The upstream issue [#2994](https://github.com/TypeCellOS/BlockNote/issues/2994) was closed on 2026-11-16, so the risk the earlier research flagged is closed upstream. I did not build a custom block in this spike.

### Tapping a control inside a custom block opens the formatting toolbar

- **Not tested.** The spike has no custom block with controls.
- **Changelogs:** the 0.58.0 notes list "Preserve node-view state and mobile editing content" ([#3299](https://github.com/TypeCellOS/BlockNote/pull/3299)). I found no entry about suppressing the toolbar for taps inside custom blocks. #20 itself called this "fixable in a real block", so it is probably still ours to do.

### The held (dragged) block renders black

- **Not tested.** It needs a real touch drag on iOS. Headless Chrome does not produce the drag preview.
- **Changelogs:** the 0.57.0 notes list "Display drag previews in Firefox and Safari" ([#3235](https://github.com/TypeCellOS/BlockNote/pull/3235)), the nearest candidate. The issue "Dragging does not work on mobile" ([#1693](https://github.com/TypeCellOS/BlockNote/issues/1693)) is **still open**. The touch-drag scroll issue [#3045](https://github.com/TypeCellOS/BlockNote/issues/3045) is closed (2026-10-14).

### Other iOS and mobile fixes closed since 0.56.0 (2026-10-14)

From the BlockNote issue tracker: [#3378](https://github.com/TypeCellOS/BlockNote/issues/3378) (the mobile toolbar block-type dropdown opened behind the on-screen keyboard; closed 2026-12-11), [#3523](https://github.com/TypeCellOS/BlockNote/issues/3523) (the code block language select did not open on iOS Safari; closed 2026-12-14), [#3302](https://github.com/TypeCellOS/BlockNote/issues/3302) (a Safari error when `event.key` is undefined; closed 2026-11-11). The 0.58.0 notes describe "smoother mobile editing": the edited text stays visible above the toolbar, and Backspace is more reliable.

### The mobile toolbar, as far as I could look at it

Observed, emulated: BlockNote has a separate `MobileFormattingToolbarController` that pins the toolbar to the bottom of the visual viewport. It is shown when the visual viewport shrinks by more than 150 px, which is its keyboard test in `useVirtualKeyboard.ts`. I reproduced that by shrinking the headless window from 844 to 520 px after selecting text. The toolbar appeared pinned to the bottom edge, styled by the same variables (third panel in the 390 px composites). This is the real code path, but a real iOS keyboard changes the visual viewport differently from a resized window.

## Observed versus docs

**Observed, in the spike**

- Four parts themed, with screenshots in Black and Light at 390 and 1280 px.
- `@blocknote/shadcn` 0.59.0 uses Base UI, with no Radix in the tree.
- `@` and `[[` item links and the Insert button work through public API.
- Bundle: 423.5 kB JS and 25.3 kB CSS gzipped; the Tiptap 3 reference is 266 kB.
- Licences: 3 MPL-2.0, 58 MIT, 1 Apache-2.0.
- From 0.56 to 0.59, 41 of 55 `--bn-*` names were removed and 263 added (a diff of the two published `style.css` files).
- `BlockNoteView` renders a default side menu in addition to a custom `SideMenuController` unless `sideMenu={false}`.

**From docs, changelogs and issue trackers (not run)**

- `shadCNComponents` supports the listed modules, without Portals in DropdownMenu, Popover and Select.
- The 0.58.0 note about updated theme variables.
- Everything in Question 5 except the emulated mobile toolbar.
- The licence terms of the `@blocknote/xl-*` packages.

## Still needs a real iPhone

- Does the plain `/` key open the slash menu from the iOS software keyboard in 0.59? (Presumably still unreliable. The Insert button covers it.)
- Does the Insert button keep the keyboard open and the cursor in place, so that the menu appears above the keyboard and can be scrolled?
- Do the `@` and `[[` menus appear and filter on the iOS keyboard (autocorrect, autocapitalise, where the `[` key sits on the Czech and English layouts)?
- The mobile formatting toolbar above a real keyboard: position, clipping at 390 px, whether its overflow scrolls by touch, safe-area insets.
- Touch drag of a block: the preview colour (the "renders black" bug), and whether dragging works at all given [#1693](https://github.com/TypeCellOS/BlockNote/issues/1693).
- Tapping a control inside a custom block (none built yet).
- Suggestion menu placement near the right screen edge (see Question 1).
- Black mode on the OLED: whether the `#101613` menus and the `#1F2925` hairlines separate from `#000` enough outdoors.

## Recommendation

**Use BlockNote (`@blocknote/shadcn`), pinned to an exact version, and keep Tiptap 3 as the fallback.**

Why BlockNote:

- The check that #26 named is passed. The four parts can look like Chronos without a fork.
- The remaining styling risk is bounded and visible: about five rules hook onto internals that could change silently. Everything else is the shadcn contract or documented variables. The escape hatch (`suggestionMenuComponent`, `SideMenu` children, `styleSpecs`) is public API and was used.
- Item links and the insert button are ordinary public API.
- The licence cost is MPL-2.0 for three packages, none of which forces the app to relicense.
- Tiptap 3 would mean writing the slash menu, side menu, toolbar and mobile toolbar ourselves, with our own iOS testing, to save about 160 kB gzipped before that UI exists. That is more work than maintaining this CSS.

Why with conditions:

- **Pin exactly, and never take a BlockNote minor release without a visual check.** The 0.56 to 0.59 variable rename is the proof. `spike/scripts/shoot.mjs` is that check; keep the idea.
- **Prefer the shadcn variables and the `suggestionMenuComponent` route over the `--bn-*` layer**, so that a rename in BlockNote variables costs a line and not a theme.
- **Revisit if the real iPhone shows that the insert flow or block dragging is unusable.** [#1693](https://github.com/TypeCellOS/BlockNote/issues/1693) is the one open upstream bug that touches a Chronos requirement.

## Proposed conclusions

Each is labelled for the owner to adopt or drop. Nothing here edits `GLOSSARY.md`, `docs/adr/` or `docs/spec/`. None contradicts an existing ADR; they sit inside ADR 0003 (identity) and ADR 0001 (PWA only).

1. **ADR:** Notes use BlockNote (`@blocknote/shadcn`), pinned to an exact version, with Tiptap 3 as the recorded fallback. This resolves the editor half of "Which editor and UI kit?" (#26).
2. **ADR:** a BlockNote release is adopted by an exact-version bump plus a screenshot review of the slash menu, side menu, formatting toolbar and insert button in Black and Light at 390 and 1280 px, because minor releases have renamed the theme variables.
3. **Spec change:** the editor offers no text or highlight colours. Remove `textColor` and `backgroundColor` from the style set and the "Colors" entry from the block menu. This follows from ADR 0003: colour carries meaning and nothing else does the same job.
4. **Spec change:** on a phone the editor has a visible Insert button that opens the slash menu, and the hover `+` is dropped there. The drag handle stays, with a left gutter.
5. **Spec change:** a Note links to another item (Event, Task, Resource, Subject or Note) as an inline chip inserted from `@` or `[[`, showing the item kind as a word and its title. The chip uses no colour per kind.
6. **Spec change:** selected and hovered rows in editor menus use the Leaf green plate with chalk text, and text selection in the editor is a green tint. Yellow is not used in the editor.
7. **Spec change (optional):** the checklist uses square tick boxes, as ADR 0003 says. The native checkbox is close but not the same, and matching it needs a custom checklist block.
8. **Glossary term:** none proposed. The glossary entry for **Note** already says it may link to any other item. The kind-as-a-word chip needs a name only if the owner wants one in the spec.
9. **Spec change (smoke test, not a decision):** put the items under "Still needs a real iPhone" on the smoke-test list for the first build that contains the editor.

## Files

- `research/blocknote-identity.md`: this finding
- `research/blocknote-identity/*.jpg`: five screenshots
- `research/blocknote-identity/spike/`: `package.json` (exact versions), `index.html`, `vite.config.mjs`, `src/App.tsx`, `src/app.css`, `src/main.tsx`, and `scripts/` (screenshots, interaction checks, bundle and licence measurement). No `node_modules`. To rerun: `npm install`, `npx vite --port 5199`, then `node scripts/shoot.mjs` from a folder that has `puppeteer-core` installed. The scripts expect the dev server on port 5199 and write to `shots/` and `out/` in the current directory.
