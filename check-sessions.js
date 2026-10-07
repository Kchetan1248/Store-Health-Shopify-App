import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function checkSessions() {
  const sessions = await prisma.session.findMany();
  console.log(`Found ${sessions.length} sessions.`);
  for (const s of sessions) {
    console.log(`Shop: ${s.shop}, Scopes: ${s.scope}`);
  }
  await prisma.$disconnect();
}

checkSessions();
