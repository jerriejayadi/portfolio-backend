import { Prisma } from '../../generated/prisma/client.js';
import { toMedia } from '../common/media';

export const entryInclude = {
  tags: { orderBy: { order: 'asc' }, include: { tag: true } },
  images: { orderBy: { order: 'asc' }, include: { media: true } },
} satisfies Prisma.EntryInclude;

type EntryWithRelations = Prisma.EntryGetPayload<{
  include: typeof entryInclude;
}>;

export function toEntryResponse(entry: EntryWithRelations) {
  const gallery = entry.images.map((img) => ({
    mediaId: img.mediaId,
    order: img.order,
    media: toMedia(img.media),
  }));
  return {
    id: entry.id,
    type: entry.type,
    title: entry.title,
    slug: entry.slug,
    summary: entry.summary,
    body: entry.body,
    repoUrl: entry.repoUrl,
    liveUrl: entry.liveUrl,
    status: entry.status,
    published: entry.published,
    year: entry.year,
    featured: entry.featured,
    order: entry.order,
    publishedAt: entry.publishedAt,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    tags: entry.tags.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug,
    })),
    gallery,
    cover: gallery.find((g) => g.order === 0)?.media ?? null,
  };
}
