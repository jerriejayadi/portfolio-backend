type MediaLike =
  | {
      id: string;
      url: string;
      alt: string | null;
      mime: string;
      width: number | null;
      height: number | null;
    }
  | null
  | undefined;

export function toMedia(m: MediaLike) {
  if (!m) return null;
  return {
    id: m.id,
    url: m.url,
    alt: m.alt,
    mime: m.mime,
    width: m.width,
    height: m.height,
  };
}
