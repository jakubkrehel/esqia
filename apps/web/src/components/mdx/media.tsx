import NextImage, { type ImageProps } from "next/image";

type MDXImageProps = Omit<ImageProps, "alt" | "fill" | "height" | "width"> & {
  alt?: string;
  height?: string | number;
  width?: string | number;
};

function toPixels(value: string | number | undefined): number | undefined {
  return typeof value === "string" ? Number.parseInt(value, 10) : value;
}

export function MDXBlockImage({
  alt = "",
  width,
  height,
  sizes = "(min-width: 616px) 576px, calc(100vw - 40px)",
  ...rest
}: MDXImageProps) {
  return (
    <span
      className="relative block w-full select-none overflow-hidden border border-preview-border"
      data-media=""
    >
      <NextImage
        {...rest}
        alt={alt}
        height={toPixels(height) ?? 630}
        sizes={sizes}
        width={toPixels(width) ?? 1200}
      />
    </span>
  );
}
