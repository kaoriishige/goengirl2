# Cloud production deployment

Deployed 2026-11-03 with explicit approvals. See DEPLOYMENT.md for live URLs, pinned images and verification. Paid generation is disabled. Remaining sections describe the design.

Project: `goengirl-95ce6`; suggested region: `asia-northeast1`.

- Netlify serves `/admin/production.html`. The new edge proxy forwards `/admin/production-api/*` only to the configured Cloud Run service. Set Netlify `PRODUCTION_WORKER_URL` to that service's HTTPS *.run.app origin after deployment.
- Cloud Run service: Dockerfile.api, port8080, request-only work. Firebase's signed Google ID token is checked again, with only goengirl.ipc@gmail.com authorized. The service must be reachable by Netlify; application authorization is mandatory even if Cloud Run IAM permits unauthenticated invocation. POST requires an allowed Origin and token-bound CSRF.
- Cloud Run Job: Dockerfile.worker, container name `worker`, one task, parallelism1, maxRetries0, timeout1800s, starting allocation 4CPU/8GiB. Measure actual resource needs on the first cloud trial. It runs VOICEVOX on loopback, composes registered PNGs, calls fal for silent video, and edits with FFmpeg. No always-on server or background thread inside an HTTP request.
- Separate PRIVATE bucket (never the existing publicly served spot-photo bucket), uniform bucket-level access, public-access prevention enforced. Do not set a deletion lifecycle until retention policy is agreed. The API and worker use Firestore `goen_production_control`; existing spot documents and rules are not changed.
- Separate API and worker service accounts: `roles/datastore.user` in this project and `roles/storage.objectAdmin` only on the artifact bucket. The API additionally needs `roles/run.jobsExecutorWithOverrides` only on this specific job. Worker needs `roles/secretmanager.secretAccessor` only on the fal secret. API needs accessor only on its CSRF secret. No project owner/editor role.
- Enable required Run, Artifact Registry, Cloud Build, Secret Manager and Firestore APIs using the project owner's deployment identity. Deployment/build identities and permissions are separate from runtime identities.

Required service environment:

```
GOEN_PRODUCTION_BUCKET=<new-private-bucket>
PRODUCTION_CLOUD_JOB=projects/goengirl-95ce6/locations/asia-northeast1/jobs/goen-production
PRODUCTION_CSRF_KEY=<Secret Manager reference, shared across instances>
PRODUCTION_PAID_GENERATION=disabled
PRODUCTION_MONTHLY_BUDGET_USD=0
```

Worker environment: same GOEN_PRODUCTION_BUCKET; FAL_API_KEY from Secret Manager. Existing Netlify/.env secrets are NOT automatically available to Cloud Run. Never put key values in CLI arguments, build context or image layers. JOB_ID/ACTION are supplied only by the dispatcher. No Gemini key required.

Prepare the allowlisted context with `node video_pipeline/production/cloud/prepare_context.mjs`. Build each image from that context, using its `video_pipeline/production/cloud/Dockerfile.api` or `.worker`. Pin resulting image digests in service/job configuration. Linux containers passed Cloud Build and deployed Cloud Run VOICEVOX/FFmpeg tests. The VOICEVOX base is pinned to the official 0.26.0 CPU image digest; its official Dockerfile places the engine at /opt/voicevox_engine.

After deployment, test health, reject unsigned/non-admin requests, admin source listing, draft and unpaid compositing. Then set a specific monthly cap and enable paid generation only for an authorized cloud test. Inspect its private persisted WAV/MP4 hashes, complete preview, duplicate-execution prevention and both approval receipts. Refresh/restart to verify restore. Do not report cloud production success based solely on local mock tests.

The monthly ledger reserves each submitted job's full budget conservatively, without automatic refunds. This is an application limit on estimated fal costs, not a guarantee on actual billing. Google storage/compute charges are separate. Unknown submission results stop for manual inspection instead of submitting another paid request.

Sources: https://docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.jobs/run ; https://docs.netlify.com/build/edge-functions/environment-variables/ ; https://github.com/VOICEVOX/voicevox_engine/blob/0.26.0/Dockerfile
