# Assembly360 2.0 — New Neon Project Setup

This build changes managed content from class-wise records to four stage-wise records:

| Stage key | Audience |
|---|---|
| `foundational` | Classes 1–2 |
| `preparatory` | Classes 3–5 |
| `middle` | Classes 6–8 |
| `secondary` | Classes 9–12 |

The public assembly wizard may still ask the visitor's class to determine presentation length, but thoughts and vocabulary are read from the shared stage pool. Admin AI collection, manual entry, CSV import and approval are stage-based.

## 1. Create a new Neon project

Create a new PostgreSQL project in Neon. Choose a region close to your Vercel deployment. Do not paste credentials into chat or commit them to Git.

## 2. Create the database schema

Open the new project's SQL Editor and run the complete file:

`db/001_fresh_neon_schema.sql`

This creates the stage-based content tables, audit table, published news table, staging table and refresh-job table. It is designed for a fresh database, not for the old class-wise database.

## 3. Configure local environment

Copy `.env.example` to `.env.local`, then fill in the values locally:

- `DATABASE_URL_POOLED`: Neon pooled connection string
- `ADMIN_SECRET`: a long random password
- `OPENROUTER_API_KEY`: primary AI provider key (optional if Gemini is configured)
- `GEMINI_API_KEY`: fallback AI provider key
- `CRON_SECRET`: long random value for Vercel Cron

Never upload `.env.local` or send it in a ZIP. The repository `.gitignore` excludes all `.env*` files except `.env.example`.

## 4. Install and test

```powershell
npm install
npm run build
npm run dev
```

Open `http://localhost:3000/admin` and sign in using `ADMIN_SECRET`.

## 5. Import legacy English content

After schema setup and admin login, use the legacy import action if enabled. It maps old classes to stages:

- 1–2 → Foundational
- 3–5 → Preparatory
- 6–8 → Middle
- 9–12 → Secondary

The supplied English dataset is imported as approved, preserving the existing dataset's original approval behavior. New AI, manual and CSV content is pending approval.

## 6. CSV templates

The Admin CSV Import Centre provides templates. Select a stage in the UI; every row in that upload is assigned to that stage. The `language` column can contain `en`/`English`, `hi`/`Hindi`, or `sa`/`Sanskrit`.

Thought columns: `language,subject,thought,sourceName,sourceUrl`

Vocabulary columns: `language,subject,word,meaning,sentence,sourceName,sourceUrl`

All imported records are saved as pending approval. Maximum 1,000 rows per upload.

## 7. News refresh

The news refresh continues to stage all 36 State/UT × 2 language editions and only publishes when all 72 are present. State RSS work is now bounded to batches of four to reduce burst throttling. Previous published editions are retained on incomplete runs.

Vercel Cron remains configured for 2:00 PM IST. Verify the deployment timezone-independent cron schedule in `vercel.json` (08:30 UTC).

## Important

This is a fresh-database version. Do not point it at the old database: the content tables and content APIs have intentionally moved to `assembly_content_thoughts` and `assembly_content_vocabulary`. Keep the old project and old Neon database untouched until the new deployment has been tested and approved.
