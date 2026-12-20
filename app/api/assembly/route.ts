
import { NextRequest, NextResponse } from "next/server";
import {
  generateAssembly,
  type Language,
} from "@/lib/assembly";
import type { StageCode } from "@/lib/stages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_LANGUAGES = [
  "English",
  "Hindi",
  "Sanskrit",
] as const;

const ALLOWED_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

const STAGE_MAP: Record<string, StageCode> = {
  Foundational: "foundational",
  foundational: "foundational",
  Preparatory: "preparatory",
  preparatory: "preparatory",
  Middle: "middle",
  middle: "middle",
  Secondary: "secondary",
  secondary: "secondary",
};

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonResponse(
        {
          error:
            "Invalid request. Please submit valid assembly details.",
        },
        400
      );
    }

    const languageInput = body.language;
    const state = body.state;

    const city =
      typeof body.city === "string"
        ? body.city.trim()
        : "";

    const stageInput =
      typeof body.stage === "string"
        ? body.stage.trim()
        : "";

    const stage = STAGE_MAP[stageInput];

    if (
      typeof languageInput !== "string" ||
      !ALLOWED_LANGUAGES.includes(
        languageInput as (typeof ALLOWED_LANGUAGES)[number]
      )
    ) {
      return jsonResponse(
        { error: "Select a supported language." },
        400
      );
    }

    const language = languageInput as Language;

    if (
      typeof state !== "string" ||
      !ALLOWED_STATES.includes(
        state as (typeof ALLOWED_STATES)[number]
      )
    ) {
      return jsonResponse(
        {
          error:
            "Select a valid State or Union Territory.",
        },
        400
      );
    }

    if (!city || city.length > 100) {
      return jsonResponse(
        {
          error:
            "Enter a valid city name (maximum 100 characters).",
        },
        400
      );
    }

    if (!stage) {
      return jsonResponse(
        { error: "Select a valid educational stage." },
        400
      );
    }

    const includeWeather =
      typeof body.includeWeather === "boolean"
        ? body.includeWeather
        : true;

    const result = await generateAssembly({
      language,
      stage,
      state,
      city,
      includeWeather,
    });

    return jsonResponse(
      result as unknown as Record<string, unknown>
    );
  } catch (error) {
    console.error("Assembly generation failed:", error);

    return jsonResponse(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to load the stored daily edition. Please try again.",
      },
      503
    );
  }
}
