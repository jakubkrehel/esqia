import { Extension } from "@tiptap/core";
import type { Mark, Node as PMNode } from "@tiptap/pm/model";
import { Plugin, type Selection, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";

function typedText(transactions: readonly Transaction[], selection: Selection) {
  const [transaction] = transactions;
  if (
    transactions.length !== 1 ||
    transaction.steps.length !== 1 ||
    transaction.getMeta("uiEvent")
  ) {
    return null;
  }
  const [step] = transaction.steps;
  const { $from, $to, from, to } = selection;
  if (
    !(step instanceof ReplaceStep) ||
    step.from !== from ||
    step.to !== to ||
    !$from.sameParent($to)
  ) {
    return null;
  }
  const { firstChild, childCount } = step.slice.content;
  return childCount === 1 && firstChild?.isText ? firstChild : null;
}

function isWrapper(mark: Mark) {
  return mark.type.name === "link" || mark.type.name === "jsx";
}

function needsWrapper(mark: Mark, inserted: PMNode) {
  return mark.type.name === "link"
    ? !mark.type.isInSet(inserted.marks)
    : mark.type.name === "jsx" && !mark.isInSet(inserted.marks);
}

const typing = new Plugin({
  appendTransaction(transactions, before, after) {
    const inserted = typedText(transactions, before.selection);
    if (!inserted) {
      return null;
    }
    const { empty, from, to } = before.selection;
    if (empty) {
      const continuing = before.storedMarks?.some(
        (mark) => isWrapper(mark) && mark.isInSet(inserted.marks)
      );
      return continuing ? after.tr.setStoredMarks(inserted.marks) : null;
    }

    const replaced = before.doc.slice(from, to).content;
    const tr = after.tr;
    for (const mark of replaced.firstChild?.marks ?? []) {
      if (
        needsWrapper(mark, inserted) &&
        replaced.content.every(
          (node) => node.isText && mark.isInSet(node.marks)
        )
      ) {
        tr.addMark(from, from + inserted.nodeSize, mark);
      }
    }
    return tr.docChanged
      ? tr.setStoredMarks(tr.doc.nodeAt(from)?.marks ?? [])
      : null;
  },
});

export const keepWrappers = Extension.create({
  addProseMirrorPlugins: () => [typing],
  name: "esqiaTyping",
});
