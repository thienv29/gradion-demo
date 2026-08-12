# Book Illustration Studio

Local-only Gradion intern assessment app. It turns pasted/uploaded book text into a five-step Gemini illustration pipeline.

## Run

```bash
cp .env.example .env.local
# set GEMINI_API_KEY in .env.local
./start.sh
```

Open http://localhost:3000.

Requires Node 22+ because the app uses native `node:sqlite`.

## Test

```bash
./test.sh
```

## Architecture

- Next.js App Router for UI and API routes.
- SQLite file in `data/app.sqlite` for users, projects, pipeline state, attempts, prompts.
- Filesystem assets in `data/assets` for book text and generated images.
- Gemini JS SDK Interactions API for notebook steps 1-5 only.
- Server-side step lock prevents duplicate Gemini calls across refreshes, double-clicks, and second tabs.
- The first Gemini step uploads the book as a document, then later text steps reuse the stored interaction ID.

If Gemini image quota is unavailable, set `IMAGE_PROVIDER=openai` plus the `OPENAI_IMAGE_*` variables in `.env.local`. Text steps still use Gemini.
For chapter illustrations, the OpenAI-compatible fallback sends a local contact-sheet reference URL when two portraits exist.

Do not deploy this publicly. It is designed for local review only.
