"use client";

import { useRef, useState } from "react";
import { Caret } from "./parts";

const EXAMPLE = "Make this page yours.";

function selectSentence(input: HTMLInputElement | null) {
  input?.focus();
  input?.select();
}

export default function Source() {
  const [sentence, setSentence] = useState(EXAMPLE);
  const [editing, setEditing] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  function finish() {
    setSentence(sentence.trim() || EXAMPLE);
    setEditing(false);
    toggle.current?.focus();
  }

  return (
    <div
      className="grid w-full grid-cols-1 border border-preview-border bg-preview-bg sm:grid-cols-2"
      data-media-block=""
    >
      <figure className="min-w-0 px-3.5 pt-1.5 sm:px-4 sm:pt-1.75">
        <figcaption className="flex h-8 items-center justify-between text-ink-secondary text-small">
          localhost:3000
          <button
            className="bracket-action text-small"
            onClick={editing ? finish : () => setEditing(true)}
            ref={toggle}
            type="button"
          >
            {editing ? "Done" : "Edit"}
          </button>
        </figcaption>
        <div className="flex min-h-15.5 items-center pt-3 pb-5 text-base leading-6 sm:min-h-22.5 sm:pt-4 sm:pb-7">
          {editing ? (
            <input
              aria-label="Example sentence"
              className="w-full min-w-0 bg-subtle caret-accent"
              onChange={(event) => setSentence(event.target.value)}
              onKeyDown={(event) => {
                if (
                  !event.nativeEvent.isComposing &&
                  (event.key === "Enter" || event.key === "Escape")
                ) {
                  event.preventDefault();
                  finish();
                }
              }}
              ref={selectSentence}
              value={sentence}
            />
          ) : (
            <span className="wrap-anywhere whitespace-pre-wrap">
              {sentence}
              <Caret />
            </span>
          )}
        </div>
      </figure>
      <figure className="min-w-0 border-preview-border border-t bg-subtle px-3.5 pt-1.5 text-ink-secondary sm:border-t-0 sm:border-s sm:px-4 sm:pt-1.75">
        <figcaption className="flex h-8 items-center text-small">
          content.mdx
        </figcaption>
        <div className="flex min-h-15.5 items-center pt-3 pb-5 text-sm leading-6 sm:min-h-22.5 sm:pt-4 sm:pb-7">
          <code className="wrap-anywhere whitespace-pre-wrap">{sentence}</code>
        </div>
      </figure>
    </div>
  );
}
