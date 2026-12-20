
import { NextRequest, NextResponse } from "next/server";
import { COOKIE, safeEqual, token } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SESSION_DURATION = 60 * 60 * 8;
const MAX_PASSWORD_LENGTH = 1024;

function response(
  data: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    },
  });
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
  };
}

export async function POST(req: NextRequest) {
  const secret = process.env.ADMIN_SECRET;

  if (!secret) {
    console.error("ADMIN_SECRET is not configured.");

    return response(
      {
        ok: false,
        error: "Administrator authentication is not configured.",
      },
      503
    );
  }

  try {
    const body = await req.json().catch(() => null);

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      typeof body.password !== "string" ||
      body.password.length === 0 ||
      body.password.length > MAX_PASSWORD_LENGTH
    ) {
      return response(
        {
          ok: false,
          error: "Please provide a valid admin password.",
        },
        400
      );
    }

    if (!safeEqual(body.password, secret)) {
      return response(
        {
          ok: false,
          error: "Invalid admin password.",
        },
        401
      );
    }

    const result = response({
      ok: true,
      message: "Administrator login successful.",
    });

    result.cookies.set(
      COOKIE,
      token(secret),
      {
        ...sessionCookieOptions(),
        maxAge: SESSION_DURATION,
      }
    );

    return result;
  } catch (error) {
    console.error("Administrator login error:", error);

    return response(
      {
        ok: false,
        error: "Unable to process the login request.",
      },
      400
    );
  }
}

export async function DELETE() {
  const result = response({
    ok: true,
    message: "Administrator session ended.",
  });

  result.cookies.set(
    COOKIE,
    "",
    {
      ...sessionCookieOptions(),
      maxAge: 0,
      expires: new Date(0),
    }
  );

  return result;
}
