import { Prisma } from '../../generated/prisma/client.js';

export const skillGroupInclude = {
  tags: { orderBy: { order: 'asc' }, include: { tag: true } },
} satisfies Prisma.SkillGroupInclude;

type SkillGroupWithRelations = Prisma.SkillGroupGetPayload<{
  include: typeof skillGroupInclude;
}>;

export function toSkillGroupResponse(g: SkillGroupWithRelations) {
  return {
    id: g.id,
    name: g.name,
    subtitle: g.subtitle,
    description: g.description,
    published: g.published,
    order: g.order,
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
    items: g.tags.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug,
    })),
  };
}
