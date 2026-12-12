function isCentralIcon(context, node) {
  if (node.name.type !== "JSXIdentifier") {
    return false;
  }
  let scope = context.sourceCode.getScope(node);
  while (scope) {
    const binding = scope.set.get(node.name.name);
    if (binding) {
      const definition = binding.defs[0];
      return (
        definition?.type === "ImportBinding" &&
        /^central-icons(?:-outlined|-sharp)?\//.test(
          definition.parent.source.value
        )
      );
    }
    scope = scope.upper;
  }
  return false;
}

const rawMode = {
  meta: {
    messages: {
      raw: 'Set mode="raw" on Central Icons to avoid SVG masks in Safari.',
    },
    schema: [],
    type: "problem",
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (!isCentralIcon(context, node)) {
          return;
        }
        const mode = node.attributes.findLast(
          (attr) => attr.name?.name === "mode"
        );
        if (mode?.value?.value !== "raw") {
          context.report({ messageId: "raw", node });
        }
      },
    };
  },
};

export default {
  meta: { name: "central-icons" },
  rules: { "raw-mode": rawMode },
};
