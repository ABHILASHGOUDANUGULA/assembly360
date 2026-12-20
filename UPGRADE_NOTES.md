# Assembly360 upgrade notes

## Implemented in this revision

- Consolidated runtime database access on `@neondatabase/serverless` using the pooled Neon URL.
- Public thought and vocabulary selection now reads exact-class, exact-language approved rows from PostgreSQL. It no longer imports the local JSON datasets into the public assembly service.
- Added `/admin` content studio with admin-password login, AI collection, manual teacher entry, pending review, approve/reject, and one-time English JSON import.
- Added Gemini Google Search grounded collection using the current `gemini-3.8-flash` model default.
- Added class-level age guidance, subject prompt input, same-language requirements and script checks (Latin for English; Devanagari for Hindi/Sanskrit).
- AI and manual records are pending by default. Only approved records are public.
- Added content hashes, duplicate protection, source metadata and admin audit events.
- Added a repeatable migration and a complete fresh-install schema.
- Fixed Hindi/Sanskrit news deduplication to preserve Unicode letters.
- News refresh now fails closed on common feed failures and only prunes old editions after all expected state/language editions save successfully.
- Assembly reads only the current date's news edition rather than silently showing stale news.
- Removed `.env.local` from the deliverable.

## Required before running

1. Copy `.env.example` to `.env.local`.
2. Set a new Neon pooled connection string, `ADMIN_SECRET`, `GEMINI_API_KEY`, and `CRON_SECRET`.
3. Existing Neon database: run `db/002_content_admin.sql`. Fresh database: run `db/schema.sql`. Do not run these against production before backing up and verifying the target database/branch.
4. Run `npm install`, `npm run lint`, and `npm run build` on your computer.
5. Open `/admin`, import the supplied English data, and test a small Hindi/Sanskrit collection. Review all AI content before approval.

## Verification status

The uploaded source archive was inspected and the changes were applied. Dependency installation in the review environment timed out, leaving dependencies incomplete; therefore a clean TypeScript check, ESLint run and production build could not be completed here. The archive is not represented as bug-free or production-certified. Run the commands above and test against a staging Neon branch before production deployment.

## Known remaining work

- The existing `assembly_news` and `assembly_news_refresh_runs` tables are retained, but the currently active RSS reader/writer still uses the simpler `daily_news` JSONB table. A later migration can consolidate these into the normalized news tables.
- CSV/XLSX bulk upload, editable pending records, role-based multi-admin accounts and automated rate limiting are not included yet.
- Sanskrit news sources are not configured.
- Google Search grounding source suggestions and links are shown in the admin review area; educators must still verify the linguistic correctness and appropriateness of each item.

## Assembly360 2.0 stage-based rebuild

See `README-NEW-NEON.md` and `db/001_fresh_neon_schema.sql`. Content is now stored by `stage_code` and `language_code`; AI collection, manual entry, CSV upload and approval use the stage model. The public assembly endpoint maps the selected educational stage to shared stage content. News refresh requests are processed in bounded groups of four State/UTs to reduce provider burst throttling.
