# Pins, offline status and Conflicts

Throwaway prototype for [What do Pins, offline status and the Conflict screen look like?](https://github.com/MatyasMayer/Chronos/issues/29). Open `pins.html` in a browser. It starts on `#a` Panel, only because that is the first letter.

**The owner has not chosen yet.** Everything below is a proposal. The behaviour was already fixed in [What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27), so this only asks how it looks and reads.

## Pins: three places for the same thing

| Variant | Pin a Subject | Leave one Resource out | A row in the list | Good | Bad |
|---|---|---|---|---|---|
| `#a` Panel | A card on top of the side panel | In the Resource's drawer | Says its state in words, always | Closest to the chosen Subject page. On a desktop it is always in sight | On a phone the card sits under all of Overview and is missing on the other tabs |
| `#b` Top bar | A button beside "…", which opens a sheet | A switch in that sheet, or in the drawer | Speaks up only when the file is **not** here | "42/45" is in sight on every tab, on both devices. One place for everything. Lists stay quiet | One tap away. One more thing in the top line |
| `#c` In the list | A card on top of the Resources tab | The mark at the end of its row | Has a mark to tap | Fastest for single files | Forty marks in a column. Easy to hit by mistake, so it offers Undo. Overview shows one line only |

**Recommendation: `#b` Top bar.** The need was "you can always see the state", and only B does that on the phone. It adds nothing above the tabs, which the owner ruled out for the Subject page. The sheet lists files with the largest first, so a full device is quick to fix.

## Conflicts: two ways to compare

| Layout | How it works | Good | Bad |
|---|---|---|---|
| `#d` Columns | All contents side by side, the same facts on the same line. Tap one: it says Keep, the others say Delete | Everything at once, as issue 27 asks. You see what gets deleted before you confirm. Three fit at 320 px | With three, the previews are small, so you need Open |
| `#e` Flip | One large preview. Buttons under it, or a swipe, swap the contents in the same place | A small change on the page jumps out | You see one at a time, so size and page count must be remembered. Bends issue 27's "side by side" |

**Recommendation: `#d` Columns.** It is the safer screen for a choice with no undo, and nothing is chosen in advance. Flip could later be what Open shows, if small previews turn out to be a problem.

`-2`, `-3` and `-del` pick two contents, three contents, and edited on one device but deleted on another.

## The same in every variant

- **This device only.** Every control and heading names the device: "Pin to this iPhone", "On this PC". No other device shows a number here.
- **The block:** one big number (42/45), the size, one bar, one sentence. The size stands there before you pin. The bar turns grey when downloading stands still.
- **Words:** "Not downloaded" means a Pin would bring it. "Left out" means your own choice beat the Pin above. "Not offline" means there is nothing to keep, as with a YouTube link. The drawer says why.
- **One button says what happens next:** "Leave out on this iPhone", "Follow BI-AG1 again, 187 MB". The rule "nearest choice wins" is never written out as a rule.
- **iPhone:** "Keep Chronos open" while downloading, because it stops when you leave the app.
- **All Pins on this device:** total size, each Pin with size and Remove, files left out, pause, and the size above which Chronos asks. It is reached from "…", from the offline block and, on a desktop, from the foot of the rail.
- **Removing a Pin** asks first, says how much it frees, and names any Pin or unsent edit that stays.

## Conflict without a colour

Yellow means live now and brick means overdue, so a Conflict has no colour. It uses form and words:

- The tag "Conflict" looks like a **pile of sheets**, with one edge for each competing content: two edges for two, three for three. The notice in the drawer has the same shape.
- The row says what happened in bold: "Changed in 3 places", "Edited and deleted".
- It goes on top of the Resources tab under "Needs you", and into the Resources card on Overview. The tab gets a two-sheets sign.
- It is not a filled ink block, because that belongs to exams.

Files and links keep the two plain icons of the Subject page. No file format has its own icon or colour, only its name (PPTX, MP4) where there is no preview.

## Files: Open, save, take back

- **iPhone:** "Open", with "Save to Files" under "…", as [How do PPTX Resources open offline?](https://github.com/MatyasMayer/Chronos/issues/31) decided.
- **Windows:** "Save and open" for files Chronos can't show, with a hint about Brave's download bubble that appears once.
- **Back in:** "Choose the edited file" is a button on both. On Windows you can also drop the file on the drawer. It says that there is no undo.
- **Offline:** "Your 13:45 edit is not sent" on the row, and a notice in the drawer.

## Questions for the owner

1. Panel, Top bar or In the list?
2. Columns or Flip? Or Columns, with Flip behind Open?
3. Does the pile of sheets read as a warning, or is it too quiet beside Overdue?
4. Is "Left out" the right word? "Leave out" and "Bring back" are not in the glossary.
5. Windows shows no free space, because Brave reported a flat 2 GB while holding 5.2 GB. Is that all right?
6. Where does "All Pins on this device" live for good: Settings, "…", or both?
7. Should "Save to Files" stay under "…", now that editing on the phone starts there?
8. After "Keep all", names get the device and time, such as "Homework 3 (iPhone 13:45).pdf". Fine?

## Trying it

- The bar at the bottom picks the variant, state, connection, device and theme. On a phone it folds into "+".
- States: `none`, `now`, `paused`, `full`, `big`, `done`, `project`, `offline`, `conflict`. A hash reads variant, state, tab, open item: `#b-now-overview-sheet`, `#a-done-resources-rec4`, `#a-full-pins`.
- **Worth trying:** start at `#a-offline-resources`, then press Offline in the bar. One edit goes through and the other becomes a Conflict.
- **Also:** at `#a-full-pins`, remove Japanese. The space comes back and downloading goes on.

## Checked, and not checked

Checked by script in headless Chrome:

- 188 screens at 320, 390 and 1280 px in both themes: no page errors, no sideways overflow, text at least 16 px, targets at least 44 px, text contrast at least 4.5:1. Text drawn inside previews and faded previews are left out of that.
- The flows: pin, size first, pause, full, large file, leave out and undo, a Project out with one file back in, a Project's own Pin, removing a Pin, taking a file in offline, reconnecting into a Conflict, keep one, keep all, restore, delete, the one-time hint, browser Back, and focus in the drawer.

Not checked or not built:

- Not run on a real iPhone or in Brave, and dropping a file was not tested.
- Downloads, saving, opening and uploads are simulated. Only a picked file's size is read.
- A new version arriving from the server while the old copy still opens is not shown.
- Add, the dock, the rail and other Subjects do nothing. Sample items are invented.
- Without a connection the fonts fall back, because they come from Google Fonts as in the other prototypes.

Screenshots: `a-panel-desktop.png`, `b-top-bar-phone.png`, `c-in-the-list-phone.png`, `d-columns-phone.png`, `e-flip-phone.png` (its third screen is the Conflict warning in the list), `pins-overview-phone.png`.
