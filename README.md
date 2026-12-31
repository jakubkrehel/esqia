# esqia

An easy way to edit Markdown and MDX directly on your page.

```sh
npm install -D esqia
```

## Next.js

Add `esqia/remark` after your other remark plugins and wrap your config.

```ts
// next.config.ts
import { withEsqia } from "esqia/next";

const withMDX = createMDX({
  options: {
    remarkPlugins: [
      ...(process.env.NODE_ENV === "development" ? ["esqia/remark"] : []),
    ],
  },
});

export default withEsqia(withMDX(nextConfig));
```

Then render it in your root layout.

<!-- biome-ignore format: the snippet is a fragment of a layout, not a whole module -->
```tsx
// app/layout.tsx
import { Esqia } from "esqia";

{process.env.NODE_ENV === "development" && <Esqia />}
```

## Astro

Install `react` and `react-dom` too, for the editor's own interface, and add the integration.

```ts
// astro.config.mjs
import { defineConfig } from "astro/config";
import esqia from "esqia/astro";

export default defineConfig({
  integrations: [esqia()],
});
```

It edits `.md` and `.mdx` files that use the site's `markdown.processor`. That has to be Sätteri, Astro's default, so sites with remark or rehype plugins aren't supported. Options go in the integration. To edit from another device, set `esqia({ remote: true })` and run `astro dev --host`.

In development each block is wrapped in a `display: contents` element, so space blocks with `gap`, or let selectors like `.prose > * + *` reach through `[data-esqia-file]`. Plugins that go through the document's top-level nodes see these elements too.

## Usage

Press ⌘⌥E, click into any markdown on the page and edit it. The change is saved to its file, as Markdown in `.md` files and as MDX in `.mdx` files.

Esqia only runs in development. It requires React 19 and either Next.js 15 or Astro 7.5, or later.

Options, shortcuts and a live demo are available at [esqia.jakub.kr](https://esqia.jakub.kr).

## License

MIT
