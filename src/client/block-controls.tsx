import { Menu } from "@base-ui/react/menu";
import { useEffect, useRef, useState } from "react";
import { WRAPPER } from "../shared/wrapper";
import { type Block, fileBlocks } from "./blocks";
import type { SlashItem } from "./commands";
import {
  dropTarget,
  edgeScroll,
  gutterPosition,
  hitTest,
  measureBlock,
  onPage,
  type Rect,
  tagPosition,
} from "./geometry";
import { GripIcon, PlusIcon, TrashIcon } from "./icons";
import { watchBlocks } from "./watch-blocks";

const MODIFIERS = new Set(["Alt", "Control", "Meta", "Shift"]);
const TYPING_PAUSE = 600;

interface Drag {
  block: Block;
  glide: boolean;
  line: Rect | null;
  moved: boolean;
}

interface BlockControlsProps {
  canOpen: boolean;
  host: HTMLElement;
  inserts: SlashItem[];
  onDelete: (block: Block) => void;
  onInsert: (block: Block, item: SlashItem) => void;
  onMove: (block: Block, target: Block | null) => void;
  pageOrigin: () => { left: number; top: number };
}

export function BlockControls({
  host,
  inserts,
  canOpen,
  onMove,
  onInsert,
  onDelete,
  pageOrigin,
}: BlockControlsProps) {
  const [hover, setHover] = useState<Block | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<Block | null>(null);
  const [adding, setAdding] = useState(false);
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const cancelDrag = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelDrag.current?.(), []);

  useEffect(() => {
    let frame = 0;
    let pointer = { x: -1, y: -1 };
    let typing = false;
    let pause: ReturnType<typeof setTimeout> | undefined;

    let invalidated = false;
    const measure = () => {
      frame = 0;
      if (cancelDrag.current) {
        return;
      }
      const next =
        typing || pointer.x < 0 ? null : hitTest(pointer.x, pointer.y);
      const refresh = invalidated;
      invalidated = false;
      setHover((current) =>
        !refresh && current?.el === next?.el ? current : next
      );
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(measure);
    };
    const invalidate = () => {
      invalidated = true;
      schedule();
    };
    const unwatch = watchBlocks(() => {
      cancelDrag.current?.();
      invalidate();
    });
    const resize = new ResizeObserver(invalidate);
    resize.observe(document.body);
    const onPointerMove = (event: PointerEvent) => {
      if (cancelDrag.current || event.composedPath().includes(host)) {
        return;
      }
      pointer = { x: event.clientX, y: event.clientY };
      typing = false;
      clearTimeout(pause);
      schedule();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const { target } = event;
      if (
        MODIFIERS.has(event.key) ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !(target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      typing = true;
      clearTimeout(pause);
      pause = setTimeout(() => {
        typing = false;
        schedule();
      }, TYPING_PAUSE);
      schedule();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!event.composedPath().includes(host)) {
        setAdding(false);
      }
    };

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", invalidate, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", invalidate);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      unwatch();
      resize.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(pause);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", invalidate, true);
      window.removeEventListener("resize", invalidate);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [host]);

  const startDrag = (
    event: React.PointerEvent<HTMLButtonElement>,
    block: Block
  ) => {
    if (event.button !== 0 || cancelDrag.current) {
      return;
    }
    event.preventDefault();
    const siblings = fileBlocks(block.file).filter(
      (sibling) => sibling.el.parentElement === block.el.parentElement
    );
    const origin = { x: event.clientX, y: event.clientY };
    let y = origin.y;
    let moved = false;
    let frame = 0;
    setDrag({ block, glide: false, line: null, moved: false });

    let scrolled = false;
    let last: Rect | null = null;
    const update = () => {
      frame = 0;
      const line = dropTarget(block, y, siblings).line;
      if (
        scrolled ||
        !last ||
        line?.top !== last.top ||
        line.left !== last.left ||
        line.width !== last.width
      ) {
        setDrag({ block, glide: !scrolled, line, moved: true });
        last = line;
      }
      scrolled = false;
      const speed = edgeScroll(y);
      if (speed) {
        window.scrollBy({ behavior: "instant", top: speed });
      }
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(update);
    };
    const onPointerMove = (move: PointerEvent) => {
      if (
        !moved &&
        Math.hypot(move.clientX - origin.x, move.clientY - origin.y) < 4
      ) {
        return;
      }
      moved = true;
      y = move.clientY;
      schedule();
    };
    const onScroll = () => {
      if (moved) {
        scrolled = true;
        schedule();
      }
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("keydown", onKeyDown, true);
      cancelDrag.current = null;
      setDrag(null);
      setHover(null);
    };
    const onPointerUp = (up: PointerEvent) => {
      stop();
      if (moved) {
        onMove(block, dropTarget(block, up.clientY, siblings).target);
      }
    };
    const onKeyDown = (key: KeyboardEvent) => {
      if (key.key === "Escape") {
        key.preventDefault();
        key.stopPropagation();
        stop();
      }
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", stop);
    cancelDrag.current = stop;
    window.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", onKeyDown, true);
  };

  const block = drag?.block ?? menu ?? hover;
  const geometry = block && measureBlock(block);
  const origin = block ? pageOrigin() : { left: 0, top: 0 };

  return (
    <Menu.Root
      modal={false}
      onOpenChange={(open) => {
        setAdding(open);
        if (open) {
          setMenu(block);
        }
      }}
      onOpenChangeComplete={(open) => open || setMenu(null)}
      open={adding}
    >
      {block && geometry && (
        <>
          <div
            className={drag?.moved ? "outline dragging" : "outline"}
            style={{
              ...onPage(geometry.rect, origin),
              borderRadius: geometry.radius || undefined,
            }}
          />
          <Gutter
            adding={adding}
            gripping={Boolean(drag)}
            onDelete={() => {
              setHover(null);
              onDelete(block);
            }}
            onGrip={(event) => startDrag(event, block)}
            ref={gutter}
            style={onPage(gutterPosition(geometry), origin)}
          />
        </>
      )}
      {drag?.line && (
        <div
          className="indicator"
          data-glide={drag.glide ? "" : undefined}
          style={onPage(drag.line, origin)}
        />
      )}
      <div ref={setPortal} />
      <Menu.Portal container={portal}>
        <Menu.Positioner
          align="start"
          anchor={gutter}
          collisionPadding={8}
          side="bottom"
          sideOffset={6}
        >
          <Menu.Popup className="menu">
            {inserts.map((item) => (
              <Menu.Item
                key={item.label}
                onClick={() => menu && onInsert(menu, item)}
              >
                <span>{item.label}</span>
                {item.hint && <span className="hint">{item.hint}</span>}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
      {block && geometry && canOpen && !drag && (
        <OpenTag block={block} style={tagPosition(geometry)} />
      )}
    </Menu.Root>
  );
}

function OpenTag({
  block,
  style,
}: {
  block: Block;
  style: React.CSSProperties;
}) {
  const [alt, setAlt] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => setAlt(event.altKey);
    const onPointerMove = (event: PointerEvent) => setAlt(event.altKey);
    const onBlur = () => setAlt(false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    if (!alt) {
      return;
    }
    document.documentElement.dataset.esqiaOpen = "";
    return () => {
      delete document.documentElement.dataset.esqiaOpen;
    };
  }, [alt]);

  if (!alt) {
    return null;
  }
  const line = block.el.getAttribute(WRAPPER.line);
  return (
    <div className="tag" style={style}>
      {block.file.split("/").at(-1)}
      {line !== null && `:${line}`}
    </div>
  );
}

function Gutter({
  adding,
  gripping,
  onDelete,
  onGrip,
  ref,
  style,
}: {
  adding: boolean;
  gripping: boolean;
  onDelete: () => void;
  onGrip: (event: React.PointerEvent<HTMLButtonElement>) => void;
  ref: React.Ref<HTMLDivElement>;
  style: React.CSSProperties;
}) {
  return (
    <div className="gutter" ref={ref} style={style}>
      <button aria-label="Delete block" onClick={onDelete} type="button">
        <TrashIcon />
      </button>
      <Menu.Trigger
        aria-label="Add below"
        data-active={adding ? "" : undefined}
      >
        <PlusIcon />
      </Menu.Trigger>
      <button
        aria-label="Drag to move"
        className="grip"
        data-active={gripping ? "" : undefined}
        onPointerDown={onGrip}
        type="button"
      >
        <GripIcon />
      </button>
    </div>
  );
}
