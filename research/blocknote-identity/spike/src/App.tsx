import { BlockNoteSchema, defaultInlineContentSpecs, defaultStyleSpecs } from "@blocknote/core";
import { SuggestionMenu } from "@blocknote/core/extensions";
import {
  SuggestionMenuController, createReactInlineContentSpec, DragHandleMenu, RemoveBlockItem, SuggestionMenuProps,
  useCreateBlockNote, SideMenuController, SideMenu, AddBlockButton, DragHandleButton,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";

// Public API only: a custom inline content type that points at another Chronos item.
const ItemRef = createReactInlineContentSpec(
  {
    type: "itemRef",
    propSchema: { kind: { default: "task" }, id: { default: "" }, title: { default: "" } },
    content: "none",
  } as const,
  {
    render: (p) => (
      <a className="item-ref" data-kind={p.inlineContent.props.kind} href={"#" + p.inlineContent.props.id}>
        <span className="k">{p.inlineContent.props.kind}</span>{p.inlineContent.props.title}
      </a>
    ),
  },
);

const schema = BlockNoteSchema.create({
  inlineContentSpecs: { ...defaultInlineContentSpecs, itemRef: ItemRef },
  // ADR 0003: colour carries meaning and nothing else does the same job, so no text or highlight colours.
  styleSpecs: (({ textColor, backgroundColor, ...rest }) => rest)(defaultStyleSpecs),
});

const ITEMS = [
  { kind: "event", id: "e1", title: "Calculus lecture" },
  { kind: "task", id: "t1", title: "Hand in homework 3" },
  { kind: "event", id: "e2", title: "Exam: Algorithms" },
  { kind: "resource", id: "r1", title: "Lecture 4 slides.pdf" },
];

const coarse = matchMedia("(max-width: 700px)").matches;
export function App() {
  const editor = useCreateBlockNote({
    schema,
    initialContent: [
      { type: "heading", props: { level: 1 }, content: "Linear algebra, week 6" },
      { type: "paragraph", content: [
        { type: "text", text: "Eigenvalues come up in the ", styles: {} },
        { type: "itemRef", props: { kind: "event", id: "e1", title: "Calculus lecture" } },
        { type: "text", text: " too. Start with the ", styles: {} },
        { type: "text", text: "characteristic polynomial", styles: { bold: true } },
        { type: "text", text: ".", styles: {} },
      ] },
      { type: "checkListItem", content: "Redo the exercises from the lab" },
      { type: "checkListItem", props: { checked: true }, content: "Read chapter 5" },
      { type: "bulletListItem", content: "Diagonalisable means n independent eigenvectors" },
      { type: "paragraph" },
    ],
  });
  (window as any).editor = editor;

  const getRefs = async (query: string): Promise<Ref[]> =>
    ITEMS.filter((i) => i.title.toLowerCase().includes(query.toLowerCase()));

  const pick = (i: Ref) => editor.insertInlineContent([{ type: "itemRef", props: i }, " "]);
  const openMenu = () => {
    editor.focus();
    editor.getExtension(SuggestionMenu)!.openSuggestionMenu("/");
  };

  return (
    <div className="app">
      <header><h1>Notes</h1></header>
      <main>
        <BlockNoteView editor={editor} theme={document.documentElement.dataset.theme === "light" ? "light" : "dark"}
          className="chronos-editor" sideMenu={false}>
          <SuggestionMenuController triggerCharacter="@" getItems={getRefs} suggestionMenuComponent={RefMenu} onItemClick={pick} />
          <SuggestionMenuController triggerCharacter="[[" getItems={getRefs} suggestionMenuComponent={RefMenu} onItemClick={pick} />
          <SideMenuController sideMenu={(p) => (
            <SideMenu {...p}>{!coarse && <AddBlockButton />}<DragHandleButton dragHandleMenu={() => <DragHandleMenu><RemoveBlockItem>Delete</RemoveBlockItem></DragHandleMenu>} /></SideMenu>
          )} />
        </BlockNoteView>
      </main>
      <button id="insert-fab" className="fab" onPointerDown={(e) => e.preventDefault()} onClick={openMenu} aria-label="Insert block">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
        <span>Insert</span>
      </button>
    </div>
  );
}

// Own list for item links, through the public suggestionMenuComponent prop. No shadcn classes involved.
type Ref = { kind: string; id: string; title: string };
function RefMenu({ items, selectedIndex, onItemClick }: SuggestionMenuProps<Ref>) {
  return (
    <div className="ref-menu" role="listbox">
      {items.map((it, i) => (
        <button key={it.id} role="option" aria-selected={i === selectedIndex} onPointerDown={(e) => e.preventDefault()} onClick={() => onItemClick?.(it)}>
          <b>{it.title}</b><span>{it.kind}</span>
        </button>
      ))}
      {items.length === 0 && <div className="none">No match</div>}
    </div>
  );
}
