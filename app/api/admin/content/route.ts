
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { isAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import {
  isStageCode,
  isLanguageCode,
  type StageCode,
  type LanguageCode,
} from "@/lib/stages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ContentType = "thought" | "vocabulary";

type ImportRecord = {
  type: ContentType;
  stage: StageCode;
  language: LanguageCode;
  subject?: string;
  thought?: string;
  word?: string;
  meaning?: string;
  sentence?: string;
  sourceName?: string;
  sourceUrl?: string;
};

type NormalizedRecord = {
  type: ContentType;
  stage: StageCode;
  language: LanguageCode;
  subject: string;
  sourceName: string;
  sourceUrl: string | null;
  thought?: string;
  word?: string;
  meaning?: string;
  sentence?: string;
  contentHash: string;
};

function rows<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }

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

function clean(value: unknown, max: number): string {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

function hash(value: string): string {
  return createHash("sha256")
    .update(value.normalize("NFKC").toLowerCase())
    .digest("hex");
}

function normalizeRecord(
  value: unknown
):
  | { ok: true; record: NormalizedRecord }
  | { ok: false; reason: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, reason: "Invalid record." };
  }

  const item = value as Record<string, unknown>;

  if (
    item.type !== "thought" &&
    item.type !== "vocabulary"
  ) {
    return { ok: false, reason: "Invalid content type." };
  }

  if (!isStageCode(item.stage)) {
    return { ok: false, reason: "Invalid educational stage." };
  }

  if (!isLanguageCode(item.language)) {
    return { ok: false, reason: "Invalid language." };
  }

  const subject = clean(item.subject, 80) || "General";
  const sourceName =
    clean(item.sourceName, 160) || "Admin supplied";

  const rawUrl = clean(item.sourceUrl, 1000);

  let sourceUrl: string | null = null;

  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);

      if (
        parsed.protocol !== "https:" ||
        !parsed.hostname ||
        parsed.username ||
        parsed.password
      ) {
        return {
          ok: false,
          reason: "Source URL must be a valid HTTPS address.",
        };
      }

      sourceUrl = parsed.toString();
    } catch {
      return {
        ok: false,
        reason: "Invalid source URL.",
      };
    }
  }

  if (item.type === "thought") {
    const thought = clean(item.thought, 1500);

    if (!thought) {
      return {
        ok: false,
        reason: "Thought is required.",
      };
    }

    return {
      ok: true,
      record: {
        type: "thought",
        stage: item.stage,
        language: item.language,
        subject,
        sourceName,
        sourceUrl,
        thought,
        contentHash: hash(thought),
      },
    };
  }

  const word = clean(item.word, 120);
  const meaning = clean(item.meaning, 500);
  const sentence = clean(item.sentence, 700);

  if (!word || !meaning || !sentence) {
    return {
      ok: false,
      reason:
        "Word, meaning and example sentence are required.",
    };
  }

  return {
    ok: true,
    record: {
      type: "vocabulary",
      stage: item.stage,
      language: item.language,
      subject,
      sourceName,
      sourceUrl,
      word,
      meaning,
      sentence,
      contentHash: hash(`${word}|${meaning}|${sentence}`),
    },
  };
}

async function insertSingle(record: NormalizedRecord) {
  const sql = getDb();

  if (record.type === "thought") {
    const result = await sql`
      INSERT INTO assembly_content_thoughts (
        stage_code,
        language_code,
        subject,
        thought,
        source_name,
        source_url,
        approval_status,
        content_hash
      )
      VALUES (
        ${record.stage},
        ${record.language},
        ${record.subject},
        ${record.thought},
        ${record.sourceName},
        ${record.sourceUrl},
        'pending',
        ${record.contentHash}
      )
      ON CONFLICT DO NOTHING
      RETURNING id
    `;

    const inserted = rows<{ id: number | string }>(result);

    if (!inserted.length) {
      return { status: "duplicate" as const };
    }

    await sql`
      INSERT INTO assembly_admin_audit (
        action,
        item_type,
        item_id,
        details
      )
      VALUES (
        'content_import',
        'thought',
        ${Number(inserted[0].id)},
        ${JSON.stringify({
          stage: record.stage,
          language: record.language,
        })}::jsonb
      )
    `;

    return { status: "inserted" as const };
  }

  const result = await sql`
    INSERT INTO assembly_content_vocabulary (
      stage_code,
      language_code,
      subject,
      word,
      meaning,
      example_sentence,
      source_name,
      source_url,
      approval_status,
      content_hash
    )
    VALUES (
      ${record.stage},
      ${record.language},
      ${record.subject},
      ${record.word},
      ${record.meaning},
      ${record.sentence},
      ${record.sourceName},
      ${record.sourceUrl},
      'pending',
      ${record.contentHash}
    )
    ON CONFLICT DO NOTHING
    RETURNING id
  `;

  const inserted = rows<{ id: number | string }>(result);

  if (!inserted.length) {
    return { status: "duplicate" as const };
  }

  await sql`
    INSERT INTO assembly_admin_audit (
      action,
      item_type,
      item_id,
      details
    )
    VALUES (
      'content_import',
      'vocabulary',
      ${Number(inserted[0].id)},
      ${JSON.stringify({
        stage: record.stage,
        language: record.language,
      })}::jsonb
    )
  `;

  return { status: "inserted" as const };
}

async function bulkInsert(records: NormalizedRecord[]) {
  const sql = getDb();

  const thoughtRecords = records
    .filter((record) => record.type === "thought")
    .map((record) => ({
      stage: record.stage,
      language: record.language,
      subject: record.subject,
      thought: record.thought,
      source_name: record.sourceName,
      source_url: record.sourceUrl,
      content_hash: record.contentHash,
    }));

  const vocabularyRecords = records
    .filter((record) => record.type === "vocabulary")
    .map((record) => ({
      stage: record.stage,
      language: record.language,
      subject: record.subject,
      word: record.word,
      meaning: record.meaning,
      sentence: record.sentence,
      source_name: record.sourceName,
      source_url: record.sourceUrl,
      content_hash: record.contentHash,
    }));

  let insertedThoughts = 0;
  let insertedVocabulary = 0;

  if (thoughtRecords.length) {
    const result = await sql`
      WITH inserted AS (
        INSERT INTO assembly_content_thoughts (
          stage_code,
          language_code,
          subject,
          thought,
          source_name,
          source_url,
          approval_status,
          content_hash
        )
        SELECT
          x.stage,
          x.language,
          x.subject,
          x.thought,
          x.source_name,
          x.source_url,
          'pending',
          x.content_hash
        FROM jsonb_to_recordset(
          ${JSON.stringify(thoughtRecords)}::jsonb
        ) AS x(
          stage text,
          language text,
          subject text,
          thought text,
          source_name text,
          source_url text,
          content_hash text
        )
        ON CONFLICT DO NOTHING
        RETURNING id, stage_code, language_code
      ),
      audited AS (
        INSERT INTO assembly_admin_audit (
          action,
          item_type,
          item_id,
          details
        )
        SELECT
          'content_import',
          'thought',
          id,
          jsonb_build_object(
            'stage', stage_code,
            'language', language_code,
            'source', 'CSV import'
          )
        FROM inserted
        RETURNING id
      )
      SELECT id FROM inserted
    `;

    insertedThoughts = rows(result).length;
  }

  if (vocabularyRecords.length) {
    const result = await sql`
      WITH inserted AS (
        INSERT INTO assembly_content_vocabulary (
          stage_code,
          language_code,
          subject,
          word,
          meaning,
          example_sentence,
          source_name,
          source_url,
          approval_status,
          content_hash
        )
        SELECT
          x.stage,
          x.language,
          x.subject,
          x.word,
          x.meaning,
          x.sentence,
          x.source_name,
          x.source_url,
          'pending',
          x.content_hash
        FROM jsonb_to_recordset(
          ${JSON.stringify(vocabularyRecords)}::jsonb
        ) AS x(
          stage text,
          language text,
          subject text,
          word text,
          meaning text,
          sentence text,
          source_name text,
          source_url text,
          content_hash text
        )
        ON CONFLICT DO NOTHING
        RETURNING id, stage_code, language_code
      ),
      audited AS (
        INSERT INTO assembly_admin_audit (
          action,
          item_type,
          item_id,
          details
        )
        SELECT
          'content_import',
          'vocabulary',
          id,
          jsonb_build_object(
            'stage', stage_code,
            'language', language_code,
            'source', 'CSV import'
          )
        FROM inserted
        RETURNING id
      )
      SELECT id FROM inserted
    `;

    insertedVocabulary = rows(result).length;
  }

  return {
    insertedThoughts,
    insertedVocabulary,
  };
}

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json(
      { ok: false, error: "Admin login required." },
      { status: 401 }
    );
  }

  try {
    const sql = getDb();

    const [wordsResult, thoughtsResult] = await Promise.all([
      sql`
        SELECT
          id,
          stage_code,
          language_code,
          subject,
          word,
          meaning,
          example_sentence,
          source_name,
          source_url,
          approval_status,
          created_at
        FROM assembly_content_vocabulary
        WHERE approval_status = 'pending'
        ORDER BY created_at DESC
        LIMIT 300
      `,
      sql`
        SELECT
          id,
          stage_code,
          language_code,
          subject,
          thought,
          source_name,
          source_url,
          approval_status,
          created_at
        FROM assembly_content_thoughts
        WHERE approval_status = 'pending'
        ORDER BY created_at DESC
        LIMIT 300
      `,
    ]);

    return NextResponse.json(
      {
        ok: true,
        words: rows(wordsResult),
        thoughts: rows(thoughtsResult),
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("Admin content retrieval failed:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to load pending content.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json(
      { ok: false, error: "Admin login required." },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => null);

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid request." },
      { status: 400 }
    );
  }

  try {
    if (body.action === "csv-import") {
      if (
        !Array.isArray(body.records) ||
        body.records.length === 0
      ) {
        return NextResponse.json(
          { ok: false, error: "No CSV records supplied." },
          { status: 400 }
        );
      }

      if (body.records.length > 1000) {
        return NextResponse.json(
          {
            ok: false,
            error: "Maximum 1,000 rows per import.",
          },
          { status: 400 }
        );
      }

      const validRecords: NormalizedRecord[] = [];
      const errors: { row: number; reason: string }[] = [];

      for (let index = 0; index < body.records.length; index++) {
        const result = normalizeRecord(body.records[index]);

        if (result.ok) {
          validRecords.push(result.record);
        } else {
          errors.push({
            row: index + 2,
            reason: result.reason,
          });
        }
      }

      const inserted = await bulkInsert(validRecords);

      const duplicates =
        validRecords.length -
        inserted.insertedThoughts -
        inserted.insertedVocabulary;

      const invalid = errors.length;

      await getDb()`
        INSERT INTO assembly_admin_audit (
          action,
          item_type,
          details
        )
        VALUES (
          'csv_import',
          'batch',
          ${JSON.stringify({
            insertedThoughts: inserted.insertedThoughts,
            insertedVocabulary: inserted.insertedVocabulary,
            duplicates,
            invalid,
            totalRows: body.records.length,
          })}::jsonb
        )
      `;

      return NextResponse.json({
        ok: true,
        insertedThoughts: inserted.insertedThoughts,
        insertedVocabulary: inserted.insertedVocabulary,
        duplicates,
        invalid,
        errors: errors.slice(0, 100),
      });
    }

    const normalized = normalizeRecord(body);

    if (!normalized.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: normalized.reason,
        },
        { status: 400 }
      );
    }

    const result = await insertSingle(normalized.record);

    return NextResponse.json({
      ok: true,
      duplicate: result.status === "duplicate",
      status: result.status,
    });
  } catch (error) {
    console.error("Admin content operation failed:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to process the content request.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json(
      { ok: false, error: "Admin login required." },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => null);

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid review request." },
      { status: 400 }
    );
  }

  const id = Number(body.id);
  const status = body.status;
  const type = body.type;

  if (
    !Number.isSafeInteger(id) ||
    id < 1 ||
    (status !== "approved" && status !== "rejected") ||
    (type !== "thought" && type !== "vocabulary")
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid review action." },
      { status: 400 }
    );
  }

  try {
    const sql = getDb();

    const result =
      type === "thought"
        ? await sql`
            UPDATE assembly_content_thoughts
            SET
              approval_status = ${status},
              reviewed_at = NOW()
            WHERE id = ${id}
              AND approval_status = 'pending'
            RETURNING id
          `
        : await sql`
            UPDATE assembly_content_vocabulary
            SET
              approval_status = ${status},
              reviewed_at = NOW()
            WHERE id = ${id}
              AND approval_status = 'pending'
            RETURNING id
          `;

    if (!rows(result).length) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Pending record not found or already reviewed.",
        },
        { status: 404 }
      );
    }

    await sql`
      INSERT INTO assembly_admin_audit (
        action,
        item_type,
        item_id
      )
      VALUES (
        ${status},
        ${type},
        ${id}
      )
    `;

    return NextResponse.json({
      ok: true,
      id,
      status,
    });
  } catch (error) {
    console.error("Content review failed:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to update the review status.",
      },
      { status: 500 }
    );
  }
}
