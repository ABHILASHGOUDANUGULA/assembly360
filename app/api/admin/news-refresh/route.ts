
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { refreshAllStateNews } from "@/lib/assembly";
import { getNewsRefreshStatus } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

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

export async function GET() {
  try {
    if (!(await isAdmin())) {
      return jsonResponse(
        {
          ok: false,
          error: "Admin login required.",
        },
        401
      );
    }

    const history = await getNewsRefreshStatus();

    return jsonResponse({
      ok: true,
      history,
    });
  } catch (error) {
    console.error("News refresh history error:", error);

    return jsonResponse(
      {
        ok: false,
        error: "Unable to load news refresh history.",
      },
      500
    );
  }
}

export async function POST() {
  try {
    if (!(await isAdmin())) {
      return jsonResponse(
        {
          ok: false,
          error: "Admin login required.",
        },
        401
      );
    }

    const result = await refreshAllStateNews({
      triggerType: "manual",
    });

    return jsonResponse({
      ok: result.complete,
      ...result,
      message: result.complete
        ? "All 72 state-language editions were published successfully."
        : `Refresh progress saved. ${result.saved} of ${result.expected} editions are ready. Unfinished tasks can be resumed. The previous published edition remains available.`,
    });
  } catch (error) {
    console.error("Manual news refresh error:", error);

    return jsonResponse(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "News refresh failed. Please try again.",
      },
      500
    );
  }
}
