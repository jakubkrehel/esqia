import Link from "next/link";

export default function Footer() {
  return (
    <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-preview-border border-t pt-4 text-small text-ink-secondary sm:mt-10 sm:text-sm">
      <Link className="bracket-action" href="/llms.txt" prefetch={false}>
        llms.txt
      </Link>
      <p className="text-pretty">
        Made by{" "}
        <a
          className="bracket-action"
          href="https://x.com/jakubkrehel"
          rel="noopener"
          target="_blank"
        >
          Jakub Krehel
        </a>
      </p>
    </footer>
  );
}
