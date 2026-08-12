# Testing

Backend tests cover the state rules that can burn API quota or lose work: identity resume, step ordering, duplicate prevention, interaction ID hydration, caps, and stale recovery. Gemini is mocked or bypassed in tests so repeated test runs never spend quota.

Frontend tests cover the state labels and progress ladder used by the project list and stepper. I would add Playwright smoke coverage next: auth, empty list, new project validation, running step, failed step, and rendered cards.

## Real test report

Run:

```bash
./test.sh
```

Latest local output:

```text
1..8
# tests 8
# pass 8
# fail 0
# duration_ms 212.68575
```

## Manual UAT

Current status:

- Sign in: pass
- Create project from pasted book text: pass
- Style step: pass with Gemini text model
- Characters step: pass with Gemini text model
- Portraits / Illustrations: pending Gemini image quota/billing

Once billing is enabled, rerun the same project flow through Portraits, Chapters, and Illustrations, then paste the final manual result here.
