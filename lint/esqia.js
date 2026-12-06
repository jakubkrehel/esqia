const directive =
  /^\s*(?:oxlint-|eslint-|biome-ignore|@ts-(?:expect-error|ignore|check|nocheck)|\/\s*<reference)/;

const noComments = {
  meta: {
    type: "suggestion",
    schema: [
      {
        type: "object",
        properties: { allowJsdoc: { type: "boolean" } },
        additionalProperties: false,
      },
    ],
    messages: {
      comment:
        "No comments in code. Name things so the code reads on its own, or put the reason in the commit.",
    },
  },
  create(context) {
    const allowJsdoc = context.options[0]?.allowJsdoc === true;
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const isJsdoc =
            comment.type === "Block" && comment.value.startsWith("*");
          if (directive.test(comment.value) || (allowJsdoc && isJsdoc)) {
            continue;
          }
          context.report({ loc: comment.loc, messageId: "comment" });
        }
      },
    };
  },
};

export default {
  meta: { name: "esqia" },
  rules: { "no-comments": noComments },
};
