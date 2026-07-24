import { Prisma } from '../../generated/prisma/client.js';
import { toMedia } from '../common/media';

export const experienceInclude = {
  logo: true,
  tags: { orderBy: { order: 'asc' }, include: { tag: true } },
} satisfies Prisma.ExperienceInclude;

type ExperienceWithRelations = Prisma.ExperienceGetPayload<{
  include: typeof experienceInclude;
}>;

export function toExperienceResponse(exp: ExperienceWithRelations) {
  return {
    id: exp.id,
    role: exp.role,
    company: exp.company,
    logo: toMedia(exp.logo),
    startDate: exp.startDate,
    endDate: exp.endDate,
    isCurrent: exp.isCurrent,
    status: exp.status,
    description: exp.description,
    published: exp.published,
    order: exp.order,
    createdAt: exp.createdAt,
    updatedAt: exp.updatedAt,
    skills: exp.tags.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug,
    })),
  };
}
