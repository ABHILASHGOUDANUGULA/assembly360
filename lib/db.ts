
import { neon } from "@neondatabase/serverless";

let cached: ReturnType<typeof neon> | undefined;

export function getDb() {
  const connectionString =
    process.env.DATABASE_URL_POOLED?.trim() ||
    process.env.DATABASE_URL?.trim();

  if (!connectionString) {
    throw new Error(
      "Database connection is not configured. Set DATABASE_URL_POOLED or DATABASE_URL in .env.local."
    );
  }

  if (!cached) {
    cached = neon(connectionString);
  }

  return cached;
}
