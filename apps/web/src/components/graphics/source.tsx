import { Caret, Chip } from "./parts";

export default function Source() {
  return (
    <div
      aria-hidden="true"
      className="w-full select-none rounded-2xl bg-preview-bg p-1 shadow-custom"
      data-media-block=""
    >
      <div className="grid overflow-hidden rounded-xl bg-preview-bg shadow-custom sm:aspect-2/1 sm:grid-cols-2">
        <div className="flex flex-col gap-5 bg-raised p-6 sm:px-8 sm:pt-20 sm:pb-0">
          <Chip>content.mdx</Chip>
          <div className="flex flex-col gap-3.5 font-mono text-ink-secondary text-small leading-6">
            <pre>
              <span className="text-ink-decorative">## </span>
              <span className="text-ink-primary">How It Works</span>
            </pre>
            <pre>
              Click into **any** markdown
              {"\n"}
              on the page and edit it.
            </pre>
          </div>
        </div>
        <div className="flex flex-col gap-5 border-line border-t p-6 sm:border-t-0 sm:border-s sm:px-8 sm:pt-20 sm:pb-0">
          <Chip>localhost:3000</Chip>
          <div className="flex flex-col gap-2">
            <p className="font-demibold font-text text-ink-primary text-xl">
              How It Works
            </p>
            <p className="text-pretty font-text text-body text-text-paragraph">
              Click into{" "}
              <strong className="font-medium text-ink-primary">any</strong>
              <Caret /> markdown on the page and edit it.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
