import { posToDOMRect } from "@tiptap/core";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ClientConfig } from "../shared/config";
import { type Format, formatOf } from "../shared/markdown";
import { Anchored } from "./anchored";
import { markOpen } from "./editor";
import { BoldIcon, CodeLargeIcon, ItalicIcon, LinkIcon } from "./icons";
import type { Run } from "./run";

const SHOW_DELAY = 600;

export function Bubble({ run, config }: { run: Run; config: ClientConfig }) {
  const selected = useSyncExternalStore(
    run.subscribeSelection,
    run.selectedState
  );
  const { editor } = run;
  const { from, to } = editor.state.selection;

  const selection = selected ? `${from}:${to}` : "";
  const linkField = useRef<HTMLInputElement>(null);
  const settled = useSettledSelection(editor.view.dom, selection);
  const selecting = !(
    !selected ||
    !settled ||
    !editor.view.hasFocus() ||
    editor.isActive("codeBlock") ||
    !editor.state.doc.textBetween(from, to)
  );
  const { draft, linking, open, setDraft } = useLinkDraft(
    selection,
    selecting,
    linkField
  );

  return (
    <Anchored
      className="panel toolbar"
      context={editor.view.dom}
      focus={linking ? linkField : undefined}
      gap={8}
      open={open}
      placement="top"
      rect={() => posToDOMRect(editor.view, from, to)}
    >
      <BubbleContent
        config={config}
        draft={draft}
        editor={editor}
        format={formatOf(run.file)}
        linkField={linkField}
        setDraft={setDraft}
      />
    </Anchored>
  );
}

function BubbleContent({
  config,
  draft,
  editor,
  format,
  linkField,
  setDraft,
}: {
  config: ClientConfig;
  draft: string | null;
  editor: Run["editor"];
  format: Format;
  linkField: RefObject<HTMLInputElement | null>;
  setDraft: (value: string | null) => void;
}) {
  const { from, to } = editor.state.selection;
  const chain = () => editor.chain().focus();
  const button = (
    label: ReactNode,
    name: string,
    active: boolean,
    action: () => void
  ) => (
    <button
      aria-label={name}
      aria-pressed={active}
      key={name}
      onClick={action}
      onMouseDown={(e) => e.preventDefault()}
      type="button"
    >
      {label}
    </button>
  );

  const toggleJsxMark = (mark: ClientConfig["marks"][number]) => {
    const type = editor.schema.marks.jsx;
    const instance = type.create({
      close: `</${mark.tag}>`,
      name: mark.tag,
      open: markOpen(mark, format),
    });
    const active = editor.isActive("jsx", { open: markOpen(mark, format) });
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        if (active) {
          tr.removeMark(from, to, instance);
        } else {
          tr.addMark(from, to, instance);
        }
        return true;
      })
      .run();
  };

  return draft === null ? (
    <>
      {button(<BoldIcon />, "Bold", editor.isActive("bold"), () =>
        chain().toggleBold().run()
      )}
      {button(<ItalicIcon />, "Italic", editor.isActive("italic"), () =>
        chain().toggleItalic().run()
      )}
      {button(<CodeLargeIcon />, "Code", editor.isActive("code"), () =>
        chain().toggleCode().run()
      )}
      {button(<LinkIcon />, "Link", editor.isActive("link"), () =>
        setDraft(
          (editor.getAttributes("link").href as string | undefined) ?? ""
        )
      )}
      {config.marks.length > 0 && <span className="sep" />}
      {config.marks.map((mark) =>
        button(
          mark.name,
          mark.name,
          editor.isActive("jsx", { open: markOpen(mark, format) }),
          () => toggleJsxMark(mark)
        )
      )}
    </>
  ) : (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.trim()) {
          chain().extendMarkRange("link").setLink({ href: draft.trim() }).run();
        } else {
          chain().extendMarkRange("link").unsetLink().run();
        }
        setDraft(null);
      }}
    >
      <input
        aria-label="Link URL"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setDraft(null);
            editor.commands.focus();
          }
        }}
        placeholder="Paste a link, or leave empty to remove"
        ref={linkField}
        value={draft}
      />
    </form>
  );
}

function useLinkDraft(
  selection: string,
  selecting: boolean,
  field: RefObject<HTMLInputElement | null>
) {
  const [link, setLink] = useState<{
    at: string;
    dismissed: boolean;
    href: string;
  } | null>(null);

  if (link && !link.dismissed && link.at !== selection) {
    setLink({ ...link, dismissed: true });
  }
  if (link?.dismissed && selecting) {
    setLink(null);
  }
  const linking = link !== null && !link.dismissed && link.at === selection;
  const open = linking || selecting;

  useEffect(() => {
    if (!linking) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const panel = field.current?.closest(".toolbar");
      if (!(panel && event.composedPath().includes(panel))) {
        setLink((current) => current && { ...current, dismissed: true });
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [linking, field]);

  return {
    draft: linking || !open ? (link?.href ?? null) : null,
    linking,
    open,
    setDraft: (href: string | null) =>
      setLink(href === null ? null : { at: selection, dismissed: false, href }),
  };
}

function useSettledSelection(target: HTMLElement, selection: string) {
  const [pressed, setPressed] = useState(false);
  const [settledOn, setSettledOn] = useState<string | null>(null);

  useEffect(() => {
    const press = () => {
      setPressed(true);
      setSettledOn(null);
    };
    const release = () => setPressed(false);
    target.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      target.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [target]);

  useEffect(() => {
    if (pressed || !selection) {
      return;
    }
    const timer = setTimeout(() => setSettledOn(selection), SHOW_DELAY);
    return () => clearTimeout(timer);
  }, [pressed, selection]);

  return !pressed && settledOn === selection;
}
