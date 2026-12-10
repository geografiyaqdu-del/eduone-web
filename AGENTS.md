# EduOne collaboration

- Track one release or repair per GitHub issue. Link that issue and the audited commit in every PR and test report.
- Dot coordinates release candidates on `review/vNNN-codex`. Codex reviews that PR. Any follow-up code and automated tests go on a separate `codex/vNNN-<topic>` branch from the reviewed commit, in a PR targeting the review branch, not `main`.
- Do not merge, change `main`, deploy Pages, apply a live migration, write production data, or upload JSON to production in a review or repair task. These are separately authorized release steps.
- Never add credentials, Supabase secrets, production records, or backups to the repository. Use disposable databases and synthetic fixtures; mock external translation requests.
- On the PR, report commit, file/line, severity, risk, exact test commands/results, and untested paths. Use the issue for coordination, not for copies of source files. After any candidate change, verify the new commit, not the old one.

## Code Review Rules

- Unanswered and wrong answers are distinct. Verify deleted/unpublished quizzes cannot re-enter review; preserve history, scores, bookmarks and unrelated local storage.
- A translated question comprises the question and all four answer options in the same locale. Incomplete or stale bundles fall back as a whole to Uzbek. Reads, reopening, and language switching must not request translation from DeepL or enqueue duplicate jobs.
- Verify admin RPC access is enforced on the server, versioned grading is consistent after edits, and deletion cannot remove activity, shared translation jobs, or the existing generic translations. Flag live writes and compatibility breaks, especially for V253 clients.
