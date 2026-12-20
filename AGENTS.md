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

## Google Play release gate

- Before coding and again before submission, check current official Google Play and Android documentation. Record date, source, release commit/build, and status (verified, gap, not applicable, or untested). A web smoke test is not Android or Play Console verification.
- Review User Data and Data Safety against actual app, WebView, backend and SDK flows: collection, purposes, required versus optional, recipients, access, storage, retention, deletion, and website/store disclosures. Verify a public HTTPS privacy policy and working in-app and external account-deletion paths. Do not invent policies, contacts, retention periods, or legal bases. See [User Data](https://support.google.com/googleplay/android-developer/answer/10144311), [Data Safety](https://support.google.com/googleplay/android-developer/answer/10787469), and [account deletion](https://support.google.com/googleplay/android-developer/answer/13327111).
- Confirm target audiences and [Families requirements](https://support.google.com/googleplay/android-developer/answer/9893335); minimize children's data. Verify content and asset rights, authentication and authorization (Google Auth, Supabase RLS, Storage and RPCs), least-privilege Android permissions, current [target API](https://support.google.com/googleplay/android-developer/answer/11926878), signed AAB and applicable device/testing requirements. Test launch, slow/offline network, navigation, login, performance and accessibility on the actual Android build.
- Keep website-originated subscriptions and Android sign-in/content access separate. Do not add in-app checkout or steer to web checkout without verifying [Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738) and obtaining approval for a product change.
- Use a separate branch and synthetic accounts in an isolated test environment. Do not change main, deploy, or modify production without separate authorization. Preserve tests, scores, results, bookmarks, the 705 legacy translations and the approved emerald design; do not re-enable automatic translation. Never put credentials or personal records in GitHub. Record gaps before approval; do not present unrun tests as passed.
