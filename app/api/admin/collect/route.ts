
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { isAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import {
  isStageCode,
  stageName,
  type StageCode,
} from "@/lib/stages";

export const runtime = "nodejs";
export const maxDuration = 60;

type Lang = "en" | "hi" | "sa";
type Kind = "thought" | "vocabulary";

const names: Record<Lang, string> = {
  en: "English",
  hi: "Hindi",
  sa: "Sanskrit",
};

function rows<T>(value: unknown): T[] {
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

function clean(value: unknown, max = 1500): string {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

function hash(value: string): string {
  return createHash("sha256")
    .update(value.normalize("NFKC").toLowerCase())
    .digest("hex");
}

function parseJson(text: string) {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start < 0 || end < start) {
    throw new Error("AI did not return valid JSON.");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

function scriptOk(text: string, lang: Lang): boolean {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));

  if (!letters.length) return false;

  const expression =
    lang === "en"
      ? /\p{Script=Latin}/u
      : /\p{Script=Devanagari}/u;

  return (
    letters.filter((c) => expression.test(c)).length /
      letters.length >=
    0.65
  );
}

async function callAI(prompt: string) {
  const openRouterKey = process.env.OPENROUTER_API_KEY;

  if (openRouterKey) {
    try {
      const response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openRouterKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer":
              process.env.NEXT_PUBLIC_SITE_URL ||
              "http://localhost:3000",
            "X-Title": "Assembly360",
          },
          body: JSON.stringify({
            model:
              process.env.OPENROUTER_MODEL ||
              "openai/gpt-4.1-mini",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.2,
            max_tokens: 8192,
          }),
          signal: AbortSignal.timeout(45000),
        }
      );

      const data = await response.json();

      if (response.ok) {
        const message = data.choices?.[0]?.message;
        const text = message?.content || "";

        if (text) {
          const sources = (
            message?.annotations || []
          )
            .filter(
              (item: any) =>
                item?.type === "url_citation" &&
                item.url_citation?.url
            )
            .map((item: any) => ({
              title:
                item.url_citation.title ||
                item.url_citation.url,
              url: item.url_citation.url,
            }));

          return {
            text,
            sources,
            provider: "OpenRouter",
          };
        }
      } else {
        console.error(
          "OpenRouter request failed:",
          response.status,
          data?.error?.message
        );
      }
    } catch (error) {
      console.error("OpenRouter connection failed:", error);
    }
  }

  const geminiKey = process.env.GEMINI_API_KEY;

  if (!geminiKey) {
    throw new Error(
      "AI provider unavailable. Check OPENROUTER_API_KEY or configure GEMINI_API_KEY."
    );
  }

  const model =
    process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 8192,
        },
      }),
      signal: AbortSignal.timeout(45000),
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.error?.message ||
        `Gemini failed (${response.status}).`
    );
  }

  const candidate = data.candidates?.[0];

  const text = (
    candidate?.content?.parts || []
  )
    .map((part: any) => part.text || "")
    .join("\n");

  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  const sources = (
    candidate?.groundingMetadata?.groundingChunks || []
  )
    .map((item: any) => item.web)
    .filter((item: any) => item?.uri)
    .map((item: any) => ({
      title: item.title || item.uri,
      url: item.uri,
    }));

  return {
    text,
    sources,
    provider: "Gemini",
  };
}

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json(
      { error: "Admin login required." },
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
      { error: "Invalid request." },
      { status: 400 }
    );
  }

  const language = body.language as Lang;
  const kind = body.kind as Kind;
  const stage = body.stage as StageCode;
  const subject = clean(body.subject, 80) || "General";

  const requestedCount = Number(body.count);
  const count = Number.isFinite(requestedCount)
    ? Math.max(1, Math.min(20, Math.floor(requestedCount)))
    : 8;

  if (
    !["en", "hi", "sa"].includes(language) ||
    !isStageCode(stage) ||
    !["thought", "vocabulary"].includes(kind)
  ) {
    return NextResponse.json(
      {
        error:
          "Select a valid language, stage and content type.",
      },
      { status: 400 }
    );
  }

  const maturity: Record<StageCode, string> = {
    foundational:
      "simple, concrete, memorable, child-friendly ideas and words. Avoid infantile or trivial content.",
    preparatory:
      "upper-primary enrichment with clear meanings, moderate challenge and practical usage.",
    middle:
      "intermediate academic vocabulary and reflective thoughts with nuance.",
    secondary:
      "advanced, precise, intellectually mature academic and literary content.",
  };

  const languageName = names[language];

  const task =
    kind === "thought"
      ? `Return ${count} original ${languageName} thoughts. Each must be meaningful, age-appropriate and naturally written. Avoid translated slogans and fabricated author attribution. Each JSON item must contain: thought, source_name, source_url.`
      : `Return ${count} genuinely enriching ${languageName} vocabulary entries. Avoid basic everyday words. Each entry must have a precise meaning and a natural example sentence in ${languageName}. Each JSON item must contain: word, meaning, example_sentence, source_name, source_url.`;

  const prompt = `
You are a careful multilingual Indian school curriculum curator.

EDUCATIONAL STAGE: ${stageName(stage)}
AGE AND DIFFICULTY: ${maturity[stage]}
LANGUAGE: Original ${languageName}
SUBJECT OR THEME: ${subject}

${task}

Rules:
1. Do not translate between languages.
2. Use the correct script for the selected language.
3. Do not invent source URLs or author names.
4. Do not repeat ideas or entries.
5. Avoid inaccurate meanings and unnatural sentences.
6. Return fewer items rather than fabricate.
7. Return only valid JSON without Markdown.

Required format:
{"items":[...]}
`;

  try {
    const ai = await callAI(prompt);
    const parsed = parseJson(ai.text);

    if (!Array.isArray(parsed.items)) {
      throw new Error("AI response does not contain an items array.");
    }

    const items = parsed.items.slice(0, count);

    const validRecords: any[] = [];
    let rejected = 0;

    for (const item of items) {
      const main =
        kind === "thought"
          ? clean(item?.thought, 1500)
          : clean(item?.word, 120);

      const meaning =
        kind === "vocabulary"
          ? clean(item?.meaning, 500)
          : "";

      const sentence =
        kind === "vocabulary"
          ? clean(item?.example_sentence, 700)
          : "";

      const contentParts = [main, meaning, sentence].filter(
        Boolean
      );

      if (
        !main ||
        (kind === "vocabulary" && (!meaning || !sentence)) ||
        !contentParts.every((value) =>
          scriptOk(value, language)
        )
      ) {
        rejected++;
        continue;
      }

      const rawUrl = clean(item?.source_url, 1000);

      const sourceUrl = /^https:\/\//i.test(rawUrl)
        ? rawUrl
        : null;

      const sourceName =
        clean(item?.source_name, 160) ||
        "AI suggestion - verify source";

      const contentHash =
        kind === "thought"
          ? hash(main)
          : hash(`${main}|${meaning}|${sentence}`);

      validRecords.push({
        stage_code: stage,
        language_code: language,
        subject,
        main,
        meaning,
        sentence,
        source_name: sourceName,
        source_url: sourceUrl,
        content_hash: contentHash,
      });
    }

    const sql = getDb();

    let saved = 0;

    if (validRecords.length > 0 && kind === "thought") {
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
        SELECT
          x.stage_code,
          x.language_code,
          x.subject,
          x.main,
          x.source_name,
          x.source_url,
          'pending',
          x.content_hash
        FROM jsonb_to_recordset(
          ${JSON.stringify(validRecords)}::jsonb
        ) AS x(
          stage_code text,
          language_code text,
          subject text,
          main text,
          source_name text,
          source_url text,
          content_hash text
        )
        ON CONFLICT DO NOTHING
        RETURNING id
      `;

      saved = rows(result).length;
    }

    if (validRecords.length > 0 && kind === "vocabulary") {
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
        SELECT
          x.stage_code,
          x.language_code,
          x.subject,
          x.main,
          x.meaning,
          x.sentence,
          x.source_name,
          x.source_url,
          'pending',
          x.content_hash
        FROM jsonb_to_recordset(
          ${JSON.stringify(validRecords)}::jsonb
        ) AS x(
          stage_code text,
          language_code text,
          subject text,
          main text,
          meaning text,
          sentence text,
          source_name text,
          source_url text,
          content_hash text
        )
        ON CONFLICT DO NOTHING
        RETURNING id
      `;

      saved = rows(result).length;
    }

    const duplicates = validRecords.length - saved;

    await sql`
      INSERT INTO assembly_admin_audit (
        action,
        item_type,
        details
      )
      VALUES (
        'ai_collect',
        ${kind},
        ${JSON.stringify({
          provider: ai.provider,
          stage,
          language,
          subject,
          requested: count,
          found: items.length,
          valid: validRecords.length,
          saved,
          duplicates,
          rejected,
        })}::jsonb
      )
    `;

    return NextResponse.json({
      ok: true,
      provider: ai.provider,
      stage,
      language,
      kind,
      found: items.length,
      saved,
      duplicates,
      rejected,
      groundingSources: ai.sources,
      approvalStatus: "pending",
    });
  } catch (error) {
    console.error("Stage content collection failed:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "AI collection failed.",
      },
      { status: 502 }
    );
  }
}
