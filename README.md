# Meeting Intelligence System

A React app for uploading timestamped transcripts, generating AI minutes, and
asking evidence-grounded questions. The API runs as an authenticated Supabase
Edge Function; Supabase Auth, PostgreSQL, and Storage hold user-isolated data.
Gemini handles analysis and chat, while PostgreSQL full-text search retrieves
transcript excerpts without an embedding model.

## 1. Set up Supabase

Create a Supabase project. In its SQL Editor, run
[`supabase/schema.sql`](./supabase/schema.sql). This creates the tables,
full-text search RPC, private transcript bucket, and row-level security
policies. Users can access only their own meetings and transcript files.

Enable the Email provider under **Authentication → Providers**. Set the
project's Site URL and allowed redirect URLs to include your frontend URL, such
as `http://localhost:5173` during local frontend development. For production
email confirmation, configure an SMTP provider in Supabase Auth.

### Assign existing meetings to an account

The migration adds a nullable `user_id` so existing rows are not deleted.
They remain hidden until assigned. After creating your first account in the
app, run this in the SQL Editor, replacing the email:

```sql
update public.meetings as meeting
set user_id = auth_user.id
from auth.users as auth_user
where lower(auth_user.email) = lower('you@example.com')
  and meeting.user_id is null;
```

Verify ownership before making the column non-null:

```sql
select count(*) as unassigned_meetings
from public.meetings
where user_id is null;
```

If that count is zero, you can optionally enforce ownership at the schema level:

```sql
alter table public.meetings alter column user_id set not null;
```

## 2. Deploy the Edge Function

Install the Supabase CLI if needed. On macOS:

```bash
brew install supabase/tap/supabase
```

Then, from the repository root:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set GEMINI_API_KEY=YOUR_GEMINI_API_KEY
supabase secrets set ALLOWED_ORIGIN=http://localhost:5173
supabase functions deploy api
```

For production, update `ALLOWED_ORIGIN` to your deployed frontend origin (for
example, `https://your-app.example.com`).

Supabase provides `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the function.
The function validates each signed-in user's JWT and uses that user's access
token with RLS; it does not need a service-role key. Keep `GEMINI_API_KEY`
server-side as a function secret. The `verify_jwt` setting is enabled in
[`supabase/config.toml`](./supabase/config.toml).

The function exposes:

- `GET /meetings` and `GET /meetings/:id`
- `POST /upload`
- `POST /meetings/:id/analyze`
- `POST /chat`
- `DELETE /meetings/:id`

## 3. Configure and run the frontend

Copy the example environment file and fill in the project's URL and public
anon/publishable key. These values are intended to be used in a browser; never
put a service-role key or Gemini key in this file.

```bash
cp frontend/.env.example frontend/.env.local
```

Then install and run the frontend:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`), create an account, and
sign in. The frontend calls the deployed Supabase API even while Vite is
running locally; no local Flask API server is needed.

To make the website available online, build it with `npm run build` and deploy
the frontend's `dist/` output to a static host such as Vercel or Netlify. Set
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in that host's build environment.

### Frontend structure

- `frontend/src/components/` contains reusable interface pieces such as the meeting sidebar, transcript viewer, chat panel, and upload dialog.
- `frontend/src/pages/` contains the authentication and signed-in workspace pages.
- `frontend/src/services/` contains Supabase setup and API requests.
- `frontend/src/utils/` contains shared display and meeting-data helpers.

## Search behavior

Transcript chunks are indexed with PostgreSQL `tsvector` and a GIN index.
Search works well when questions share important terms with the transcript and
supports English word forms, but unlike vector search it may miss synonyms or
paraphrases with little vocabulary overlap. Gemini still reasons over retrieved
evidence and cites speakers and timestamps; it does not create embeddings.
The migration keeps the old vector column nullable for compatibility, but the
Edge Function no longer reads or writes it.

## Chat response caching

Chat uses a per-user PostgreSQL cache for exact matches. The key includes the
meeting scope, question, recent conversation history, and model versions; a
match is reused for five minutes. It does not use embeddings; it stores the
generated answer and citation metadata, not transcript excerpts or conversation
history. Changes to a user's meeting data clear that user's cached responses,
and RLS keeps cache entries isolated between accounts.

For an existing project, run the updated
[`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor, then
deploy the updated function from the repository root:

```bash
supabase functions deploy api
```

To verify caching in the app:

1. Ask a question in a meeting or in **All meetings**. This request is a cache
   miss and generates the response.
2. Reload the page to clear the in-memory chat history, keep the same scope, and
   ask the exact same question within five minutes. The assistant message should
   show a **Cached response** badge.
3. Upload, analyze, or delete a meeting, then repeat the same question. The
   meeting change clears the user's cache, so the response should be generated
   again. A caching write problem is shown below the generated answer without
   discarding that answer.
4. Sign in as another account and ask the same question. That account has a
   separate cache.

## Chat content guardrails

Chat uses Gemini safety filters plus server-side instructions to block sexually
explicit content, illicit-drug discussion, dangerous instructions, hate, and
harassment. Blocked requests receive a clear refusal instead of a generated
answer. Chat citation cards show the speaker and timestamp without quoting the
transcript excerpt; users can open the transcript separately for its original
content.

These safeguards apply to AI chat only. They do not scan or reject uploaded
transcripts, change transcript display, or moderate generated meeting analysis.

## Optional: prepare sample transcripts

The AMI exporter is independent of the web app. With Python 3.11 or newer:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install datasets
python scripts/prepare_ami_transcripts.py
```

Files are written to `./sample_transcripts/`. The public dataset can be accessed
without a Hugging Face token.
