# Notebook Notes

Reference: `google-gemini/cookbook/examples/Book_illustration.ipynb`

What I mapped into this app:

- Upload the book once as a document/file and start a stored interaction.
- Chain text steps with `previous_interaction_id` instead of resending the book text.
- Generate or register an art style before any downstream prompts.
- Ask for structured JSON prompts with `{ name, prompt }`.
- Restrict character references to adult characters.
- Generate portraits after character prompts.
- Generate chapter prompts after character prompts so scenes can reuse character descriptions.
- Generate chapter illustrations after portraits so the image interaction can preserve consistency.

Scope intentionally excluded:

- Veo animation.
- Lyria music.
- TTS narration.
- Audiobook/media mixing.

Assessment-specific caps:

- Characters capped server-side at 2.
- Chapters capped server-side at 1.

Local quota note:

- Text models were smoke-tested successfully.
- Image generation currently requires Gemini image quota/billing on the API project.
