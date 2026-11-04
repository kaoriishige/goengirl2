> 現行の運用はMiniMax 768p・通常1人・工程別承認・手動入力対応です。最新仕様と本番反映の境界は `MINIMAX_AUTOMATION.md`（controlからは1階層上）と `PROCESS_AUDIT.md` を参照してください。以下には以前の実装説明も含まれます。

2026-11-04 MiniMax 768p + autopilot implementation: see ../MINIMAX_AUTOMATION.md. Automatic paid work remains disabled; these changes are not yet deployed.

# Authenticated production control

`admin/production.html` is linked from the existing video management screen. Admin Google sign-in is unchanged. Draft -> unpaid image composition -> budget-confirmed paid generation -> private preview -> two approval receipt records -> delivery. Approvals are recorded by the administrator; they do not authenticate the store/referrer independently. No external messages are sent.

The actual common worker is production/pipeline.mjs. Cloud dispatch returns immediately; runJob uploads checkpoints and artifacts to a private bucket, with Firestore CAS leases and job-idempotent budget reservations. Known fal requests resume; unknown submissions require intervention. Video playback supports authenticated byte ranges using the existing secure admin cookie. Frontend never receives API keys, private contact fields, local paths or raw state files.

For local development: `node video_pipeline/production/control/server.mjs` listens only on127.0.0.1:9326. Existing Firebase session token reads canonical stores through their unchanged rules. Set an explicit PRODUCTION_MONTHLY_BUDGET_USD and PRODUCTION_PAID_GENERATION=enabled only when an actual paid test is authorized. Default is unpaid preparation/viewing only. Route /admin/production-api/* from the local admin preview to9326; do not expose this local server publicly.

Tests: `node test/production_control_test.mjs` verifies real RSA-signed test JWT validation, CSRF/origin checks, canonical consent, duplicate dispatch, budget, checkpoint storage, private video ranges and version-bound approvals with an injected producer. It does NOT call paid APIs or assert real Cloud Run availability. See ../cloud/README.md for the undeployed cloud placement plan.
