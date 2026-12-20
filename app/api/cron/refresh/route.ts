
import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { refreshAllStateNews } from "@/lib/assembly";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

function jsonResponse(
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

function verifySecret(
  authorization: string | null,
  secret: string
): boolean {
  if (!authorization) return false;

  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(authorization);

  return (
    expected.length === received.length &&
    timingSafeEqual(expected, received)
  );
}

async function handleRefresh(req: NextRequest) {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    console.error("CRON_SECRET is not configured.");

    return jsonResponse(
      {
        ok: false,
        error: "CRON_SECRET is not configured.",
      },
      503
    );
  }

  if (!verifySecret(req.headers.get("authorization"), secret)) {
    return jsonResponse(
      {
        ok: false,
        error: "Unauthorized.",
      },
      401
    );
  }

  try {
    const result = await refreshAllStateNews({
      triggerType: "automatic",
    });

    if (result.complete) {
      console.info(
        "Automatic news refresh completed successfully.",
        {
          saved: result.saved,
          expected: result.expected,
        }
      );

      return jsonResponse({
        ok: true,
        ...result,
        message:
          "All state-language news editions were refreshed and published successfully.",
      });
    }

    console.warn(
      "Automatic news refresh is incomplete. Progress has been saved.",
      {
        saved: result.saved,
        expected: result.expected,
      }
    );

    return jsonResponse({
      ok: true,
      ...result,
      message:
        "News refresh is incomplete. Successfully processed editions have been saved. Unfinished tasks can be resumed by the next scheduled refresh or an authorised manual refresh.",
    });
  } catch (error) {
    console.error("Automatic news refresh failed:", error);

    return jsonResponse(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Daily news refresh failed.",
      },
      500
    );
  }
}

export async function GET(req: NextRequest) {
  return handleRefresh(req);
}

export async function POST(req: NextRequest) {
  return handleRefresh(req);
}
