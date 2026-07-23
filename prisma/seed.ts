import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  await prisma.profile.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      name: 'Jerrie Jayadi',
      role: 'Frontend Engineer',
      location: 'Surabaya, Indonesia',
      status: 'Giving my best',
      bio: "I build the front end of things — the screens people actually touch.",
    },
  });

  await prisma.siteSettings.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      siteTitle: 'JerrieJayadi',
      domain: 'jerriejayadi.dev',
      theme: 'DARK',
    },
  });

  console.log('Seed complete: profile + site settings singletons.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
