import { PrismaClient, Prisma } from "@prisma/client";

export { PrismaClient, Prisma };
export type Tx = Prisma.TransactionClient;

/** One client per process; pool of 10 per instance (SAD section 20). */
export function createPrismaClient(url = process.env.DATABASE_URL): PrismaClient {
  // Without a URL, defer the error to the first query instead of failing at construction,
  // so test files whose suites are skipped can still be loaded.
  if (!url) return new PrismaClient();
  return new PrismaClient({ datasources: { db: { url: withPool(url) } } });
}

function withPool(url: string | undefined): string | undefined {
  if (!url || url.includes("connection_limit=")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=10`;
}
