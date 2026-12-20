
import { getDb } from "@/lib/db";

export type AssemblyLanguage = "English" | "Hindi" | "Sanskrit";
export type NewsLanguage = "English" | "Hindi";
export type RefreshTrigger = "automatic" | "manual";
export type RefreshItemStatus =
  | "pending"
  | "running"
  | "succeeded"
  | "failed";

type StageCode =
  | "foundational"
  | "preparatory"
  | "middle"
  | "secondary";

type LanguageCode = "en" | "hi" | "sa";

type RefreshItem = {
  state: string;
  language: NewsLanguage;
  status: RefreshItemStatus;
  attempt_count: number;
  last_error: string | null;
};

function getRows<T = Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];

  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows: unknown }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }

  return [];
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Creates a refresh job or resumes an unfinished job for the same edition.
 * A different active job is never silently replaced.
 */
export async function startNewsRefreshJob(input: {
  triggerType: RefreshTrigger;
  editionDate: string;
  windowStart: Date;
  windowEnd: Date;
  statesExpected: number;
  languagesExpected: number;
}) {
  const sql = getDb();

  const activeResult = await sql`
    SELECT id, edition_date
    FROM assembly_news_refresh_jobs
    WHERE status = 'running'
    ORDER BY started_at DESC
    LIMIT 1
  `;

  const active = getRows<{
    id: number | string;
    edition_date: string;
  }>(activeResult)[0];

  if (active) {
    if (String(active.edition_date).slice(0, 10) === input.editionDate) {
      return Number(active.id);
    }

    throw new Error(
      "Another news refresh is already running. Please wait for it to finish."
    );
  }

  // Resume a partial or failed job for this same edition, if one exists.
  const resumableResult = await sql`
    SELECT id
    FROM assembly_news_refresh_jobs
    WHERE edition_date = ${input.editionDate}
      AND status IN ('partial', 'failed')
    ORDER BY started_at DESC
    LIMIT 1
  `;

  const resumable = getRows<{ id: number | string }>(resumableResult)[0];

  if (resumable) {
    try {
      const resumedResult = await sql`
        UPDATE assembly_news_refresh_jobs
        SET
          status = 'running',
          completed_at = NULL,
          error_details = '[]'::jsonb
        WHERE id = ${Number(resumable.id)}
          AND status IN ('partial', 'failed')
        RETURNING id
      `;

      const resumed = getRows<{ id: number | string }>(resumedResult)[0];
      if (resumed) return Number(resumed.id);
    } catch (error) {
      throw new Error(
        `Unable to resume refresh job: ${getErrorMessage(error)}`
      );
    }
  }

  try {
    const result = await sql`
      INSERT INTO assembly_news_refresh_jobs (
        trigger_type,
        status,
        edition_date,
        window_start,
        window_end,
        states_expected,
        languages_expected
      )
      VALUES (
        ${input.triggerType},
        'running',
        ${input.editionDate},
        ${input.windowStart.toISOString()},
        ${input.windowEnd.toISOString()},
        ${input.statesExpected},
        ${input.languagesExpected}
      )
      RETURNING id
    `;

    const row = getRows<{ id: number | string }>(result)[0];

    if (!row) throw new Error("Unable to create news refresh job.");

    return Number(row.id);
  } catch (error) {
    const message = getErrorMessage(error);

    if (
      message.includes("assembly_news_one_active_job_idx") ||
      message.includes("duplicate key")
    ) {
      throw new Error(
        "Another news refresh is already running. Please wait."
      );
    }

    throw error;
  }
}

/**
 * Creates the 72 state/language tasks.
 * Existing successful tasks are preserved when a job is resumed.
 */
export async function initializeNewsRefreshItems(
  runId: number,
  states: string[],
  languages: NewsLanguage[]
) {
  const sql = getDb();

  const items = states.flatMap((state) =>
    languages.map((language) => ({ state, language }))
  );

  if (items.length === 0) {
    throw new Error("No state-language refresh items were supplied.");
  }

  await sql`
    INSERT INTO assembly_news_refresh_items (
      run_id,
      state,
      language,
      status
    )
    SELECT
      ${runId},
      item.state,
      item.language,
      'pending'
    FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb)
      AS item(state TEXT, language TEXT)
    ON CONFLICT (run_id, state, language) DO NOTHING
  `;

  const result = await sql`
    SELECT COUNT(*)::int AS total
    FROM assembly_news_refresh_items
    WHERE run_id = ${runId}
  `;

  const total = Number(
    getRows<{ total: number | string }>(result)[0]?.total || 0
  );

  if (total !== items.length) {
    throw new Error(
      `Refresh task setup mismatch: ${total} of ${items.length} tasks exist.`
    );
  }

  return total;
}

/** Save common news once so resumed batches can reuse it. */
export async function saveRefreshCommonPayload(
  runId: number,
  payload: unknown,
  windowLabel: string
) {
  const sql = getDb();

  await sql`
    UPDATE assembly_news_refresh_jobs
    SET
      common_payload = ${JSON.stringify(payload)}::jsonb,
      window_label = ${windowLabel}
    WHERE id = ${runId}
      AND status = 'running'
  `;
}

/** Read common news already saved for a refresh job. */
export async function readRefreshCommonPayload(runId: number) {
  const sql = getDb();

  const result = await sql`
    SELECT common_payload, window_label
    FROM assembly_news_refresh_jobs
    WHERE id = ${runId}
  `;

  return getRows<{
    common_payload: unknown;
    window_label: string | null;
  }>(result)[0] ?? null;
}

/**
 * Recover tasks abandoned by an interrupted server request.
 * Successful tasks are never changed.
 */
export async function recoverStaleNewsRefreshItems(
  runId: number,
  staleMinutes = 5
) {
  const sql = getDb();

  const safeMinutes = Math.max(2, Math.min(30, staleMinutes));

  const result = await sql`
    UPDATE assembly_news_refresh_items
    SET
      status = 'failed',
      last_error = 'Previous collection request was interrupted. Eligible for retry.',
      completed_at = NULL,
      updated_at = NOW()
    WHERE run_id = ${runId}
      AND status = 'running'
      AND started_at < NOW() - (${safeMinutes} * INTERVAL '1 minute')
    RETURNING id
  `;

  return getRows(result).length;
}

/** Return unfinished tasks that have not exhausted their retry allowance. */
export async function getPendingNewsRefreshItems(
  runId: number,
  maxAttempts = 3,
  limit = 8
): Promise<RefreshItem[]> {
  const sql = getDb();

  const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)));
  const safeAttempts = Math.max(1, Math.min(10, Math.floor(maxAttempts)));

  const result = await sql`
    SELECT
      state,
      language,
      status,
      attempt_count,
      last_error
    FROM assembly_news_refresh_items
    WHERE run_id = ${runId}
      AND status IN ('pending', 'failed')
      AND attempt_count < ${safeAttempts}
    ORDER BY
      CASE WHEN status = 'pending' THEN 0 ELSE 1 END,
      state,
      language
    LIMIT ${safeLimit}
  `;

  return getRows<RefreshItem>(result);
}

/**
 * Claims one task before collection.
 * The conditional update prevents two requests from claiming the same task.
 */
export async function claimNewsRefreshItem(
  runId: number,
  state: string,
  language: NewsLanguage,
  maxAttempts = 3
) {
  const sql = getDb();

  const result = await sql`
    UPDATE assembly_news_refresh_items
    SET
      status = 'running',
      attempt_count = attempt_count + 1,
      started_at = NOW(),
      completed_at = NULL,
      updated_at = NOW(),
      last_error = NULL
    WHERE run_id = ${runId}
      AND state = ${state}
      AND language = ${language}
      AND status IN ('pending', 'failed')
      AND attempt_count < ${maxAttempts}
    RETURNING id
  `;

  return getRows(result).length > 0;
}

/** Save an edition and mark its task successful. */
export async function markNewsRefreshItemSucceeded(
  runId: number,
  state: string,
  language: NewsLanguage,
  payload: unknown,
  editionDate: string
) {
  const sql = getDb();

  await sql`
    INSERT INTO daily_news_staging (
      run_id,
      edition_date,
      state,
      language,
      payload
    )
    VALUES (
      ${runId},
      ${editionDate},
      ${state},
      ${language},
      ${JSON.stringify(payload)}::jsonb
    )
    ON CONFLICT (run_id, edition_date, state, language)
    DO UPDATE SET
      payload = EXCLUDED.payload,
      created_at = NOW()
  `;

  await sql`
    UPDATE assembly_news_refresh_items
    SET
      status = 'succeeded',
      last_error = NULL,
      completed_at = NOW(),
      updated_at = NOW()
    WHERE run_id = ${runId}
      AND state = ${state}
      AND language = ${language}
  `;
}

/** Record a failed attempt. The task can be retried by a later batch. */
export async function markNewsRefreshItemFailed(
  runId: number,
  state: string,
  language: NewsLanguage,
  error: unknown
) {
  const sql = getDb();
  const message = getErrorMessage(error).slice(0, 2000);

  await sql`
    UPDATE assembly_news_refresh_items
    SET
      status = 'failed',
      last_error = ${message},
      completed_at = NULL,
      updated_at = NOW()
    WHERE run_id = ${runId}
      AND state = ${state}
      AND language = ${language}
  `;
}

/** Read task counts for progress displays and publication checks. */
export async function getNewsRefreshProgress(runId: number) {
  const sql = getDb();

  const result = await sql`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'succeeded')::int AS succeeded,
      COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
      COUNT(*) FILTER (WHERE status = 'running')::int AS running,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
    FROM assembly_news_refresh_items
    WHERE run_id = ${runId}
  `;

  const row = getRows<{
    total: number | string;
    succeeded: number | string;
    pending: number | string;
    running: number | string;
    failed: number | string;
  }>(result)[0];

  return {
    total: Number(row?.total || 0),
    succeeded: Number(row?.succeeded || 0),
    pending: Number(row?.pending || 0),
    running: Number(row?.running || 0),
    failed: Number(row?.failed || 0)
  };
}

/**
 * Compatibility helper for older callers.
 * New collection code should use markNewsRefreshItemSucceeded.
 */
export async function saveStagedEdition(
  runId: number,
  state: string,
  language: NewsLanguage,
  payload: unknown,
  editionDate: string
) {
  const sql = getDb();

  await sql`
    INSERT INTO daily_news_staging (
      run_id,
      edition_date,
      state,
      language,
      payload
    )
    VALUES (
      ${runId},
      ${editionDate},
      ${state},
      ${language},
      ${JSON.stringify(payload)}::jsonb
    )
    ON CONFLICT (run_id, edition_date, state, language)
    DO UPDATE SET
      payload = EXCLUDED.payload,
      created_at = NOW()
  `;
}

/**
 * Atomically publishes all staged editions and removes old/staging records.
 * If the staged count is not exactly expected, no publication or cleanup occurs.
 */
export async function publishStagedEdition(
  runId: number,
  editionDate: string,
  expected: number
) {
  const sql = getDb();

  const result = await sql`
    WITH staged_count AS (
      SELECT COUNT(*)::int AS total
      FROM daily_news_staging
      WHERE run_id = ${runId}
        AND edition_date = ${editionDate}
    ),
    published AS (
      INSERT INTO daily_news (
        edition_date,
        state,
        language,
        payload,
        refreshed_at
      )
      SELECT
        staging.edition_date,
        staging.state,
        staging.language,
        staging.payload,
        NOW()
      FROM daily_news_staging AS staging
      CROSS JOIN staged_count
      WHERE staging.run_id = ${runId}
        AND staging.edition_date = ${editionDate}
        AND staged_count.total = ${expected}
      ON CONFLICT (edition_date, state, language)
      DO UPDATE SET
        payload = EXCLUDED.payload,
        refreshed_at = NOW()
      RETURNING 1
    ),
    removed_staging AS (
      DELETE FROM daily_news_staging
      WHERE run_id = ${runId}
        AND edition_date = ${editionDate}
        AND (SELECT COUNT(*) FROM published) = ${expected}
      RETURNING 1
    ),
    removed_old AS (
      DELETE FROM daily_news
      WHERE edition_date < ${editionDate}
        AND (SELECT COUNT(*) FROM published) = ${expected}
      RETURNING 1
    )
    SELECT
      staged_count.total AS staged,
      (SELECT COUNT(*)::int FROM published) AS published,
      (SELECT COUNT(*)::int FROM removed_staging) AS staging_removed,
      (SELECT COUNT(*)::int FROM removed_old) AS old_removed
    FROM staged_count
  `;

  const row = getRows<{
    staged: number | string;
    published: number | string;
  }>(result)[0];

  const staged = Number(row?.staged || 0);
  const published = Number(row?.published || 0);

  if (staged !== expected || published !== expected) {
    throw new Error(
      `Publication stopped: ${staged} staged and ${published} published out of ${expected} required editions.`
    );
  }

  return { staged, published };
}

export async function finishNewsRefreshJob(
  runId: number,
  input: {
    status: "succeeded" | "partial" | "failed";
    statesCompleted: number;
    languagesCompleted: number;
    storiesSaved: number;
    errors: string[];
  }
) {
  const sql = getDb();

  await sql`
    UPDATE assembly_news_refresh_jobs
    SET
      status = ${input.status},
      states_completed = ${input.statesCompleted},
      languages_completed = ${input.languagesCompleted},
      stories_saved = ${input.storiesSaved},
      error_details = ${JSON.stringify(input.errors)}::jsonb,
      completed_at = CASE
        WHEN ${input.status} = 'succeeded' THEN NOW()
        ELSE NOW()
      END
    WHERE id = ${runId}
  `;
}

export async function getNewsRefreshStatus() {
  const sql = getDb();

  const result = await sql`
    SELECT
      id,
      trigger_type,
      status,
      edition_date,
      window_start,
      window_end,
      window_label,
      states_expected,
      states_completed,
      languages_expected,
      languages_completed,
      stories_saved,
      error_details,
      started_at,
      completed_at
    FROM assembly_news_refresh_jobs
    ORDER BY started_at DESC
    LIMIT 20
  `;

  return getRows(result);
}

export async function readDailyEdition(
  state: string,
  language: NewsLanguage,
  editionDate: string
) {
  const sql = getDb();

  const result = await sql`
    SELECT payload, edition_date, refreshed_at
    FROM daily_news
    WHERE state = ${state}
      AND language = ${language}
      AND edition_date = ${editionDate}
    LIMIT 1
  `;

  const rows = getRows<{
    payload: Record<string, unknown>;
    edition_date: string;
    refreshed_at: string;
  }>(result);

  if (rows.length === 0) return null;

  return {
    ...rows[0].payload,
    editionDate: rows[0].edition_date,
    refreshedAt: rows[0].refreshed_at
  };
}

export async function pruneOldEditions(editionDate: string) {
  const sql = getDb();

  await sql`
    DELETE FROM daily_news
    WHERE edition_date < ${editionDate}
  `;
}

export async function readApprovedThought(
  stageCode: StageCode,
  languageCode: LanguageCode
) {
  const sql = getDb();

  const result = await sql`
    SELECT thought, source_name, source_url, id
    FROM assembly_content_thoughts
    WHERE stage_code = ${stageCode}
      AND language_code = ${languageCode}
      AND approval_status = 'approved'
    ORDER BY md5(id::text || CURRENT_DATE::text)
    LIMIT 1
  `;

  return getRows(result)[0] ?? null;
}

export async function readApprovedVocabulary(
  stageCode: StageCode,
  languageCode: LanguageCode,
  subject?: string
) {
  const sql = getDb();

  const result = subject
    ? await sql`
        SELECT word, meaning, example_sentence, source_name, source_url, id
        FROM assembly_content_vocabulary
        WHERE stage_code = ${stageCode}
          AND language_code = ${languageCode}
          AND approval_status = 'approved'
          AND subject = ${subject}
        ORDER BY md5(id::text || CURRENT_DATE::text)
        LIMIT 1
      `
    : await sql`
        SELECT word, meaning, example_sentence, source_name, source_url, id
        FROM assembly_content_vocabulary
        WHERE stage_code = ${stageCode}
          AND language_code = ${languageCode}
          AND approval_status = 'approved'
        ORDER BY md5(id::text || CURRENT_DATE::text)
        LIMIT 1
      `;

  return getRows(result)[0] ?? null;
}
