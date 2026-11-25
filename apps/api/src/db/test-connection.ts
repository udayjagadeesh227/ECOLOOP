import { prisma } from "./prisma.js";

async function testConnection() {
  try {
    await prisma.$connect();

    await prisma.$queryRaw`SELECT 1`;

    console.log("SUCCESS: EcoLoop connected to Supabase PostgreSQL.");
  } catch (error) {
    console.error("FAILED: Database connection test failed.");
    console.error(error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

testConnection();