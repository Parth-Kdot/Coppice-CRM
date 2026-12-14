import { getImageProps } from "next/image";

export type ShotImage = { src: string; width: number; height: number; alt: string };

// A screenshot of the app, served through Next's image optimizer (a 1x and a 2x file from the one
// master in public/landing/). <Image> would write style="color:transparent" on the img, which the
// strict style-src policy blocks in production, so this takes the same props from getImageProps
// and drops the style. Sizing comes from the landing CSS.
export function Shot({ image, sizes, className, priority = false }: { image: ShotImage; sizes: string; className?: string; priority?: boolean }) {
  const { props } = getImageProps({ ...image, sizes, priority, quality: 75 });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { style, ...rest } = props;
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img {...rest} className={className} />;
}
