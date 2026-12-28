"use client";

import Keys from "@/components/keys";

const ABOVE_TOOLBAR = 2_147_483_647;

function point(button: HTMLButtonElement) {
  const trigger = document
    .querySelector("esqia-ui")
    ?.shadowRoot?.querySelector<HTMLElement>(".trigger");
  if (!trigger) {
    return;
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rect = trigger.getBoundingClientRect();
  trigger.animate(
    reduced ? { opacity: [1, 0.3, 1] } : { scale: [1, 1.25, 1] },
    { duration: 450, easing: "ease-out" }
  );
  if (reduced) {
    return;
  }
  const rings = button.querySelector<HTMLElement>("[data-rings]");
  if (!rings) {
    return;
  }
  Object.assign(rings.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  for (const [index, ring] of Array.from(rings.children).entries()) {
    for (const animation of ring.getAnimations()) {
      animation.cancel();
    }
    ring.animate(
      { opacity: [0, 0.7, 0], offset: [0, 0.15, 1], scale: [1, 2.8] },
      { duration: 1100, delay: index * 300, easing: "ease-out" }
    );
  }
}

export default function EditShortcut() {
  const keys = <Keys keys={["⌘", "⌥", "E"]} />;
  return (
    <span>
      <span className="pointer-fine:hidden">
        <span className="inline-flex gap-0.75">{keys}</span> on desktop
      </span>
      <button
        className="hidden gap-0.75 pointer-fine:inline-flex"
        onClick={(event) => point(event.currentTarget)}
        title="Locate the edit button"
        type="button"
      >
        {keys}
        <span
          aria-hidden="true"
          className="pointer-events-none fixed"
          data-rings=""
          style={{ zIndex: ABOVE_TOOLBAR }}
        >
          {[0, 1, 2].map((index) => (
            <span
              className="absolute inset-0 rounded-full border-2 border-ink-primary opacity-0"
              key={index}
            />
          ))}
        </span>
      </button>
    </span>
  );
}
