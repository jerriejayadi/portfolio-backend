import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/**
 * Creates the first operator account.
 *
 * Registration is gated on the whitelist, and nothing can add a whitelist entry
 * without an account already existing — so a fresh database cannot bootstrap
 * itself through the API. This closes that loop.
 *
 * Idempotent: re-running promotes the account to admin but never overwrites a
 * password that was changed after the fact, unless SEED_ADMIN_FORCE_PASSWORD is
 * set.
 */
async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL;
  if (!email) {
    console.log('Skipping admin seed: SEED_ADMIN_EMAIL is not set.');
    return;
  }

  const password = process.env.SEED_ADMIN_PASSWORD;
  const rounds = Number(process.env.BCRYPT_ROUNDS ?? 10);
  const passwordHash = password ? await bcrypt.hash(password, rounds) : null;

  await prisma.whitelist.upsert({
    where: { email },
    update: {},
    create: { email },
  });

  const forcePassword = process.env.SEED_ADMIN_FORCE_PASSWORD === 'true';
  const existing = await prisma.user.findUnique({ where: { email } });

  await prisma.user.upsert({
    where: { email },
    update: {
      role: 'admin',
      // Only touch the password when explicitly asked to; a deploy must not
      // silently reset a password the operator rotated through the API.
      ...(forcePassword && passwordHash ? { passwordHash } : {}),
    },
    create: {
      email,
      name: process.env.SEED_ADMIN_NAME ?? 'Admin',
      role: 'admin',
      // null is valid: the account can sign in with Google only.
      passwordHash,
    },
  });

  const action = existing ? 'promoted existing' : 'created';
  const credentials = passwordHash ? 'password + Google' : 'Google only';
  console.log(`Admin seed: ${action} ${email} (${credentials}).`);
}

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

  await seedAdmin();

  console.log('Seed complete: profile + site settings singletons.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
