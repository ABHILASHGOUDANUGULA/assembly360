
import { cookies } from "next/headers";
import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

const COOKIE = "assembly_admin";

function token(secret: string): string {
  return createHmac("sha256", secret)
    .update("assembly360-admin-session-v1")
    .digest("hex");
}

export function safeEqual(
  a: string,
  b: string
): boolean {
  if (
    typeof a !== "string" ||
    typeof b !== "string"
  ) {
    return false;
  }

  const aa = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");

  if (aa.length !== bb.length) {
    return false;
  }

  return timingSafeEqual(aa, bb);
}

export async function isAdmin(): Promise<boolean> {
  const secret = process.env.ADMIN_SECRET;

  if (!secret) {
    return false;
  }

  try {
    const jar = await cookies();
    const value = jar.get(COOKIE)?.value || "";

    if (!/^[a-f0-9]{64}$/i.test(value)) {
      return false;
    }

    return safeEqual(value, token(secret));
  } catch (error) {
    console.error(
      "Administrator authentication check failed:",
      error
    );

    return false;
  }
}

export { COOKIE, token };
