import Keys from "@/components/keys";

const SHORTCUTS = [
  {
    keys: ["⌘", "⌥", "E"],
    label: "Toggle edit mode",
  },
  {
    keys: ["Esc"],
    label: "Save and exit",
  },
  {
    keys: ["/"],
    label: "Open the insert menu",
  },
  {
    keys: ["⌘", "⇧", "↑"],
    label: "Move the block up",
  },
  {
    keys: ["⌘", "⇧", "↓"],
    label: "Move the block down",
  },
  {
    keys: ["⌘", "Z"],
    label: "Undo the last change",
  },
  {
    keys: ["⌘", "⇧", "Z"],
    label: "Redo the last change",
  },
];

export default function Shortcuts() {
  return (
    <>
      <h2 className="section-heading mt-12 mb-3 sm:mt-16">
        Keyboard shortcuts
      </h2>
      <dl className="flex flex-col gap-3 text-small text-text-paragraph sm:text-sm">
        {SHORTCUTS.map(({ keys, label }) => (
          <div className="flex items-center gap-3" key={label}>
            <dt className="flex flex-1 items-center gap-3 after:flex-1 after:border-preview-border after:border-t after:border-dotted">
              {label}
            </dt>
            <dd className="flex flex-none items-center gap-0.75">
              <Keys keys={keys} />
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
