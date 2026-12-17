# Meeting Intelligence System

A local full-stack app for uploading timestamped meeting transcripts, generating
AI minutes, searching transcript excerpts, and asking evidence-grounded questions.
The backend uses Gemini for analysis/chat, local Sentence Transformers for
embeddings, and Supabase for storage/search; the frontend runs with Vite.
Gemini uses `gemini-3.5-flash-lite` for analysis and chat, falling back to
`gemini-3.1-flash-lite` only when the primary model is unavailable. Fallback use
is reported by the API and shown in the UI.

## Prerequisites

- Python 3.11 or newer
- Node.js 20 or newer
- A Supabase project
- A Google Gemini API key

## 1. Configure Supabase

In the Supabase SQL Editor, run [`supabase/schema.sql`](./supabase/schema.sql).
It enables `pgvector`, creates the meeting and chunk tables, adds the
`match_transcript_chunks` RPC and creates a private `transcripts` storage bucket.
The backend uses the Supabase service-role key, so keep it server-side and never
put it in frontend environment variables.
Transcript and query embeddings use the local
[`all-mpnet-base-v2`](https://huggingface.co/sentence-transformers/all-mpnet-base-v2)
model. It produces 768-dimensional vectors to match the `vector(768)` database
column and avoids Gemini embedding API quotas. Its model weights download from
Hugging Face on the first embedding request; inference runs locally on CPU.

## 2. Configure and run the backend

From the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
cp backend/.env.example backend/.env
```

Edit `backend/.env` and set:

```dotenv
GEMINI_API_KEY=your-gemini-api-key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

Start Flask from the repository root:

```bash
.venv/bin/python backend/app.py
```

The API is available at `http://localhost:5050/api`.

## 3. Run the frontend

In a second terminal, from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`).
The frontend defaults to the local Flask API. To override it, set
`VITE_API_BASE_URL` in `frontend/.env.local`.

## 4. Prepare sample transcripts (optional)

The AMI dataset is streamed and only transcript columns are read; audio is not
decoded. Install the optional exporter dependency and generate the first ten
training meetings:

```bash
.venv/bin/python -m pip install datasets
.venv/bin/python scripts/prepare_ami_transcripts.py
```

Files are written to `./sample_transcripts/`. To change the split or number of
meetings:

```bash
.venv/bin/python scripts/prepare_ami_transcripts.py \
  --split validation \
  --max-meetings 15 \
  --output-dir ./sample_transcripts
```

Use the app's upload control to upload one or more generated `.txt` files.
The public dataset can be accessed without a Hugging Face token.
