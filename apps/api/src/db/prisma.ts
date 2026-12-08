import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

const isVercel = process.env.VERCEL === "1";
if (!isVercel) {
  dotenv.config({
    path: fileURLToPath(new URL("../../../../.env", import.meta.url)),
  });
}

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured");
}

const adapter = new PrismaPg({
  connectionString,
  ...(isVercel && { max: 2, connectionTimeoutMillis: 5000 }),
});

export const prisma = new PrismaClient({
  adapter,
});
