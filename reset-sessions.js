import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function resetSessions() {
  try {
    const deleted = await prisma.session.deleteMany();
    console.log(`✅ Deleted ${deleted.count} old sessions. User will be forced to re-authenticate and grant new permissions!`);
  } catch (error) {
    console.error("❌ Failed to delete sessions:", error);
  } finally {
    await prisma.$disconnect();
  }
}

resetSessions();
