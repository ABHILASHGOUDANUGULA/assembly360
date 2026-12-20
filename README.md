# Assembly360 — India-wide school morning assembly

Next.js application for school assemblies with language, stage, class, state and city selection. The public website reads approved educational content from Neon PostgreSQL. Admins can collect original-language vocabulary and thoughts using Gemini Google Search grounding, review them, and publish only approved records.

## Important behaviour

- Public visitors do not trigger AI collection.
- Thought and vocabulary records are selected by exact class and language (`en`, `hi`, `sa`). There is no cross-language fallback or automatic translation.
- Vocabulary is stored item-by-item with meaning, example sentence, subject, source and approval status.
- AI suggestions are always `pending`; the admin must approve them before public display.
- The supplied English JSON files can be imported once from the admin screen. Hindi and Sanskrit data must be collected or imported as original-language material.
- News currently uses a shared `daily_news` PostgreSQL table for English and Hindi editions. The pre-existing `assembly_news` and `assembly_news_refresh_runs` tables are retained for the normalized news pipeline but are not yet the active public reader.
- The daily news refresh is configured for 08:30 UTC (14:00 IST). Older `daily_news` editions are pruned only after all 36 State/UT editions for both languages have been saved successfully.
- Weather is fetched for the selected city and is not part of the shared news edition.

## Setup

1. Install Node.js 20.9 or later.
2. Extract the ZIP and open the project folder in VS Code.
3. Run `npm install`.
4. Copy `.env.example` to `.env.local`.
5. Add your Neon pooled connection string to `DATABASE_URL_POOLED`. You may also set `DATABASE_URL` as a fallback. Do not use a `NEXT_PUBLIC_` prefix for secrets.
6. Add `ADMIN_SECRET` (a long random password) and `GEMINI_API_KEY`. `GEMINI_MODEL` defaults to `gemini-3.8-flash`.
7. For a new Neon database, run `db/schema.sql` in Neon SQL Editor. For an existing database where the `assembly_thoughts` and `assembly_vocabulary` tables already exist, run `db/002_content_admin.sql`.
8. Run `npm run dev` and open `http://localhost:3000`.

## Admin content studio

1. Open `/admin` and sign in using `ADMIN_SECRET`.
2. Choose language, class, subject, item type (New Words or Thoughts) and count.
3. Click **Search & collect**. Gemini Search grounding looks for source material in the requested language and asks the model to return structured educational records.
4. Suggestions are stored as pending records. Review spelling, grammar, meaning, age suitability and source evidence. Approve or reject each record.
5. Use **Add content collected by a teacher** to enter original words/thoughts collected from textbooks or educators; these also enter pending review.
6. Use **Import existing English JSON datasets into PostgreSQL** to seed the supplied English vocabulary and thoughts. This import is idempotent and does not translate English content.
7. Only approved records are served to the public assembly page.

### AI content quality and limitations

Google Search grounding provides current web evidence and source metadata, but it does not guarantee that a word, meaning, quotation or grammar is correct. Hindi and Sanskrit content must be checked by a competent native-language educator before approval. The application deliberately prefers fewer results over invented material.

## News refresh

The Vercel Cron entry in `vercel.json` calls `/api/cron/refresh` at 08:30 UTC. Configure `CRON_SECRET` in Vercel and use the same secret when manually triggering the endpoint. Vercel Cron uses UTC schedules; the configured time corresponds to 2 PM IST. On plans with execution-time limits, the refresh may need to be split into batches.

To manually refresh locally, call the endpoint with an Authorization Bearer header containing your local `CRON_SECRET`. Do not expose that value in browser code or screenshots.

## Environment variables

See `.env.example`. At minimum configure `DATABASE_URL_POOLED`, `ADMIN_SECRET`, `GEMINI_API_KEY`, and `CRON_SECRET`. `WEATHER_API_KEY` is optional; Open-Meteo is used as fallback.

## Security checklist before deployment

- Keep `.env.local` out of ZIP files and Git. `.gitignore` excludes it.
- Rotate any API keys or database passwords that have ever been pasted into chat or included in an archive.
- Use a strong, unique `ADMIN_SECRET`; configure HTTPS in production.
- Add rate limiting to admin login and AI collection endpoints at the hosting/WAF layer.
- Use a staging Neon branch for migration and import testing before production.
- Keep AI output pending until reviewed by an educator.

## Verification

Run `npm install`, `npm run lint` and `npm run build`. Then test: admin login; one vocabulary collection; one thought collection; duplicate handling; approval/rejection; English dataset import; public rendering for each language/class; and the daily news refresh.

A successful code build does not prove external API credentials, Neon permissions, Gemini grounding quota or Vercel Cron execution. Those must be tested in the deployed environment. No software can be guaranteed bug-free; this project should be tested on staging before production use.
