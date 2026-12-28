import { Esqia } from "esqia";
import Docs from "@/components/docs";
import FinePointer from "@/components/fine-pointer";
import Footer from "@/components/footer";
import InstallCard from "@/components/install-card";
import Shortcuts from "@/components/shortcuts";
import ToolbarGraphic from "@/components/toolbar-graphic";
import Content from "./content.mdx";
import { CONTENT, source } from "./source";

export default function Page() {
  return (
    <main className="mx-auto box-content flex max-w-xl flex-col px-5 pt-13 pb-13 sm:pt-21.5 sm:pb-18">
      <div className="mb-7 w-fit max-w-full pt-0.5 pb-1.5 mask-fade-x sm:mb-10">
        <ToolbarGraphic />
      </div>
      <header>
        <div className="flex items-center justify-between gap-3 border-preview-border border-b pb-2.5 sm:pb-3.25">
          <h1 className="text-title font-bold max-sm:text-2xl">Esqia</h1>
          <nav
            aria-label="Project links"
            className="flex gap-4 text-small sm:gap-5 sm:text-sm"
          >
            <a
              className="bracket-action"
              href="https://github.com/jakubkrehel/esqia"
              rel="noopener"
              target="_blank"
            >
              GitHub
            </a>
            <a
              className="bracket-action"
              href="https://www.npmjs.com/package/esqia"
              rel="noopener"
              target="_blank"
            >
              npm
            </a>
          </nav>
        </div>
        <p className="mt-4 text-pretty text-body text-text-paragraph sm:mt-5">
          Edit MDX directly on your Next.js page. Esqia saves your changes to
          the source file during development.
        </p>
      </header>
      <InstallCard />
      <Content />
      <Shortcuts />
      <Docs />
      <Footer />
      <FinePointer>
        {process.env.NODE_ENV === "development" ? (
          <Esqia />
        ) : (
          <Esqia
            demo={{
              smartypants: { dashes: false },
              sources: { [CONTENT]: source },
            }}
          />
        )}
      </FinePointer>
    </main>
  );
}
