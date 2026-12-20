
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import vocabulary from "@/data/vocabulary.json";
import thoughts from "@/data/thoughts.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type StageCode =
  | "foundational"
  | "preparatory"
  | "middle"
  | "secondary";

type LegacyVocabulary = {
  class: number | string;
  slNo?: number;
  word?: string;
  meaning?: string;
  sentence?: string;
};

type LegacyThought = {
  class: number | string;
  slNo?: number;
  thought?: string;
};

function jsonResponse(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}

function getStage(value: number | string): StageCode | null {
  const classNumber = Number(value);

  if (
    !Number.isInteger(classNumber) ||
    classNumber < 1 ||
    classNumber > 12
  ) {
    return null;
  }

  if (classNumber <= 2) return "foundational";
  if (classNumber <= 5) return "preparatory";
  if (classNumber <= 8) return "middle";

  return "secondary";
}

function getRows<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];

  if (
    value &&
    typeof value === "object" &&
    "rows" in value &&
    Array.isArray((value as { rows: unknown }).rows)
  ) {
    return (value as { rows: T[] }).rows;
  }

  return [];
}

function clean(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";

  return value
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export async function POST() {
  if (!(await isAdmin())) {
    return jsonResponse(
      { ok: false, error: "Admin login required." },
      401
    );
  }

  try {
    const sql = getDb();

    const vocabularyRows =
      getRows<LegacyVocabulary>(vocabulary);

    const thoughtRows =
      getRows<LegacyThought>(thoughts);

    const validVocabulary = vocabularyRows
      .map((item) => ({
        stage: getStage(item.class),
        word: clean(item.word, 120),
        meaning: clean(item.meaning, 500),
        sentence: clean(item.sentence, 700),
      }))
      .filter(
        (item) =>
          item.stage !== null &&
          item.word.length > 0 &&
          item.meaning.length > 0 &&
          item.sentence.length > 0
      );

    const validThoughts = thoughtRows
      .map((item) => ({
        stage: getStage(item.class),
        thought: clean(item.thought, 1500),
      }))
      .filter(
        (item) =>
          item.stage !== null &&
          item.thought.length > 0
      );

    let insertedVocabulary = 0;
    let insertedThoughts = 0;

    if (validVocabulary.length > 0) {
      const result = await sql`
        INSERT INTO assembly_content_vocabulary (
          stage_code,
          language_code,
          subject,
          word,
          meaning,
          example_sentence,
          source_name,
          approval_status,
          content_hash
        )
        SELECT
          x.stage,
          'en',
          'General',
          x.word,
          x.meaning,
          x.sentence,
          'Supplied English dataset',
          'pending',
          md5(
            lower(
              trim(x.word) || '|' ||
              trim(x.meaning) || '|' ||
              trim(x.sentence)
            )
          )
        FROM jsonb_to_recordset(
          ${JSON.stringify(validVocabulary)}::jsonb
        ) AS x(
          stage text,
          word text,
          meaning text,
          sentence text
        )
        ON CONFLICT DO NOTHING
        RETURNING id
      `;

      insertedVocabulary = getRows(result).length;
    }

    if (validThoughts.length > 0) {
      const result = await sql`
        INSERT INTO assembly_content_thoughts (
          stage_code,
          language_code,
          subject,
          thought,
          source_name,
          approval_status,
          content_hash
        )
        SELECT
          x.stage,
          'en',
          'General',
          x.thought,
          'Supplied English dataset',
          'pending',
          md5(lower(trim(x.thought)))
        FROM jsonb_to_recordset(
          ${JSON.stringify(validThoughts)}::jsonb
        ) AS x(
          stage text,
          thought text
        )
        ON CONFLICT DO NOTHING
        RETURNING id
      `;

      insertedThoughts = getRows(result).length;
    }

    const duplicateVocabulary =
      validVocabulary.length - insertedVocabulary;

    const duplicateThoughts =
      validThoughts.length - insertedThoughts;

    const invalidVocabulary =
      vocabularyRows.length - validVocabulary.length;

    const invalidThoughts =
      thoughtRows.length - validThoughts.length;

    await sql`
      INSERT INTO assembly_admin_audit (
        action,
        item_type,
        details
      )
      VALUES (
        'legacy_import',
        'english_dataset',
        ${JSON.stringify({
          source: "Supplied English JSON datasets",
          totalVocabulary: vocabularyRows.length,
          totalThoughts: thoughtRows.length,
          insertedVocabulary,
          insertedThoughts,
          duplicateVocabulary,
          duplicateThoughts,
          invalidVocabulary,
          invalidThoughts,
          classesSupported: "1-12",
          languagesImported: ["en"],
          approvalStatus: "pending",
        })}::jsonb
      )
    `;

    return jsonResponse({
      ok: true,
      language: "en",
      approvalStatus: "pending",
      totalVocabulary: vocabularyRows.length,
      totalThoughts: thoughtRows.length,
      insertedVocabulary,
      insertedThoughts,
      duplicateVocabulary,
      duplicateThoughts,
      invalidVocabulary,
      invalidThoughts,
      message:
        "English content mapped to educational stages and saved for approval. Hindi and Sanskrit are not translated or fabricated.",
    });
  } catch (error) {
    console.error("Legacy English import failed:", error);

    return jsonResponse(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Legacy import failed.",
      },
      500
    );
  }
}
