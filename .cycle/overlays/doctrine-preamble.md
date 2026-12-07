**How this repo works.** `CLAUDE.md` holds the rules and `pnpm lint` the ones a machine can check; this pipeline is only the order of work. Where they disagree, `CLAUDE.md` wins and the disagreement is a finding.

- An issue whose Acceptance asks for a unit test, a mock or a new Playwright spec is mis-scoped: restate it as a property, a corpus row, a golden or a scorecard metric (`docs/TESTING.md`).
- The issue is the unit of work. Where the work stands is on the issues and pull requests, never in a file; `docs/decisions/` is the record of why.
