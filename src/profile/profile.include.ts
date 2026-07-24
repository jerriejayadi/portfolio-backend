import { Prisma } from '../../generated/prisma/client.js';
import { toMedia } from '../common/media';

export const profileInclude = {
  avatar: true,
  coreStack: { orderBy: { order: 'asc' }, include: { tag: true } },
} satisfies Prisma.ProfileInclude;

type ProfileWithRelations = Prisma.ProfileGetPayload<{
  include: typeof profileInclude;
}>;

export function toProfileResponse(p: ProfileWithRelations) {
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    location: p.location,
    status: p.status,
    bio: p.bio,
    avatar: toMedia(p.avatar),
    coreStack: p.coreStack.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug,
    })),
    updatedAt: p.updatedAt,
  };
}
