import { IconArrowsZoom } from "central-icons/IconArrowsZoom";
import { IconColumnWideAdd } from "central-icons/IconColumnWideAdd";
import { IconDifferenceModified } from "central-icons/IconDifferenceModified";
import { IconFontStyle } from "central-icons/IconFontStyle";
import { IconFormsCircleSquare } from "central-icons/IconFormsCircleSquare";
import { IconMultiMedia } from "central-icons/IconMultiMedia";

const ICONS = {
  components: IconFormsCircleSquare,
  diff: IconDifferenceModified,
  drag: IconArrowsZoom,
  media: IconMultiMedia,
  slash: IconColumnWideAdd,
  text: IconFontStyle,
};

export default function Point({ icon }: { icon: keyof typeof ICONS }) {
  const Icon = ICONS[icon];
  return (
    <span
      className="absolute top-0 -inset-s-px flex h-lh items-center"
      data-point=""
    >
      <span className="flex size-6 items-center justify-center border border-preview-border bg-subtle">
        <Icon className="size-3.5 text-ink-secondary" mode="raw" />
      </span>
    </span>
  );
}
