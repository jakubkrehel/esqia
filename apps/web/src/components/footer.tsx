import Link from "next/link";

export default function Footer() {
  return (
    <footer className="mt-16 flex items-center justify-between font-text text-body text-ink-secondary sm:mt-16">
      <Link
        className="article-underline font-book"
        href="/llms.txt"
        prefetch={false}
      >
        llms.txt
      </Link>
      <p className="text-pretty text-ink-faint">
        Made by{" "}
        <a
          className="article-underline text-ink-secondary"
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
