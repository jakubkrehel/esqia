import { useEffect, useRef } from "react";
import { Anchored } from "./anchored";
import type { SlashMenu } from "./commands";
import type { Run } from "./run";

export function Slash({ run, slash }: { run: Run; slash: SlashMenu }) {
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const item = active.current;
    const list = item?.parentElement;
    if (item && list && list.scrollHeight > list.clientHeight) {
      const options = {
        block: "nearest",
        inline: "nearest",
        container: "nearest",
      } as const;
      item.scrollIntoView(options);
    }
  }, [slash.active, slash.items]);
  if (slash.items.length === 0) {
    return null;
  }

  return (
    <>
      <Anchored
        className="panel menu"
        context={run.editor.view.dom}
        label="Insert block"
        placement="bottom-start"
        rect={slash.rect}
        role="listbox"
      >
        {slash.items.map((item, index) => (
          <button
            aria-selected={index === slash.active}
            data-active={index === slash.active ? "" : undefined}
            key={item.id}
            onClick={() => run.slash.choose(item)}
            onMouseDown={(event) => event.preventDefault()}
            ref={index === slash.active ? active : undefined}
            role="option"
            tabIndex={-1}
            type="button"
          >
            <span>{item.label}</span>
            {item.hint && <span className="hint">{item.hint}</span>}
          </button>
        ))}
      </Anchored>
      <div aria-live="polite" className="announce">
        {slash.items[slash.active]?.label}
      </div>
    </>
  );
}
