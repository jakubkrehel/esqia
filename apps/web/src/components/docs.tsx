import pierreDarkVibrant from "@pierre/theme/pierre-dark-vibrant";
import pierreLightVibrant from "@pierre/theme/pierre-light-vibrant";
import { Fragment, type ReactNode } from "react";
import {
  type BundledLanguage,
  codeToTokens,
  type ThemeRegistration,
} from "shiki";
import CopyButton from "@/components/ui/copy-button";
import {
  LAYOUT,
  MARKS,
  NEXT_CONFIG,
  OPTIONS,
  SMARTYPANTS,
  SNIPPETS,
} from "@/lib/snippets";

function shikiTheme(theme: typeof pierreLightVibrant): ThemeRegistration {
  return {
    colors: theme.colors,
    name: theme.name,
    tokenColors: [...theme.tokenColors],
    type: theme.type,
  };
}

const THEMES = {
  dark: shikiTheme(pierreDarkVibrant),
  light: shikiTheme(pierreLightVibrant),
};

async function CodeBlock({
  code,
  lang,
  title,
}: {
  code: string;
  lang: BundledLanguage;
  title: string;
}) {
  const { tokens } = await codeToTokens(code, {
    defaultColor: false,
    lang,
    themes: THEMES,
  });

  return (
    <figure className="preview-code my-6 overflow-hidden">
      <figcaption className="flex items-center justify-between gap-2 border-preview-border border-b px-4 py-1.5 text-small">
        <span className="truncate text-ink-secondary">{title}</span>
        <CopyButton duration={2000} label="Copy code" text={code} />
      </figcaption>
      <pre className="tab-size-4 wrap-anywhere whitespace-pre-wrap p-4 text-xs leading-5.5 sm:text-small">
        <code className="font-mono" data-theme="">
          {tokens.map((line, index) => (
            <Fragment key={index}>
              {index > 0 && "\n"}
              <span>
                {line.map((token) => (
                  <span key={token.offset} style={token.htmlStyle}>
                    {token.content}
                  </span>
                ))}
              </span>
            </Fragment>
          ))}
        </code>
      </pre>
    </figure>
  );
}

function Paragraph({ children }: { children: ReactNode }) {
  return (
    <p className="text-pretty text-body text-text-paragraph">{children}</p>
  );
}

function InlineCode({ children }: { children: ReactNode }) {
  return <code className="code-inline">{children}</code>;
}

export default function Docs() {
  return (
    <>
      <h2 className="section-heading mt-12 mb-3 sm:mt-16">Setup</h2>
      <Paragraph>
        Add <InlineCode>esqia/remark</InlineCode> after your other remark
        plugins and wrap your Next.js config with{" "}
        <InlineCode>withEsqia</InlineCode>.
      </Paragraph>
      <CodeBlock code={NEXT_CONFIG} lang="ts" title="next.config.ts" />
      <Paragraph>
        Then add the <InlineCode>{"<Esqia />"}</InlineCode> component to your
        root layout. Esqia only runs in development, so nothing changes in
        production.
      </Paragraph>
      <CodeBlock code={LAYOUT} lang="tsx" title="app/layout.tsx" />
      <Paragraph>
        To configure it, pass options as the second argument to{" "}
        <InlineCode>withEsqia</InlineCode>.
      </Paragraph>
      <CodeBlock code={OPTIONS} lang="ts" title="next.config.ts" />
      <Paragraph>
        <InlineCode>snippets</InlineCode> are blocks you can insert while
        writing, like your own components. Type <InlineCode>/</InlineCode> on an
        empty line to pick one.
      </Paragraph>
      <CodeBlock code={SNIPPETS} lang="ts" title="next.config.ts" />
      <Paragraph>
        <InlineCode>marks</InlineCode> add buttons to the toolbar that appears
        when you select text, like one for a serif font.
      </Paragraph>
      <CodeBlock code={MARKS} lang="ts" title="next.config.ts" />
      <Paragraph>
        <InlineCode>smartypants</InlineCode> takes the same settings as{" "}
        <InlineCode>remark-smartypants</InlineCode>, if your site uses it, so
        quotes and dashes look right while you type.
      </Paragraph>
      <CodeBlock code={SMARTYPANTS} lang="ts" title="next.config.ts" />
    </>
  );
}
