# Live usiscm drawing mint (native B2 only)

This repository (`cdnighthawk/USIS_CRM`) is **not** https://www.usiscm.com. The live Flask site is **`cdnighthawk/CM_Deploy`** (Render service `usis-cm`). Desktop USISPdfApp 0.1.202 Phase B talks to that API.

This agent implemented the mint fix in `CM_Deploy` but could not push a branch there (`cursor[bot]` has no write access). Apply the patch on `CM_Deploy`, or grant write access and cherry-pick commit `527c778` from a local clone.

## What was wrong

`POST /api/v1/jobs/<id>/drawings` and `POST /api/v1/drawings/<id>/upload-session` call `native_upload_hint_for_drawing`. When native `b2_authorize_account` → `b2_get_upload_url` failed, that helper **locally signed an S3 PUT** (`generate_presigned_url`). S3 signing does not call B2, so mint still returned `https://s3.us-west-004.backblazeb2.com/...&X-Amz-Credential=...`. Desktop correctly refuses that with `S3_FALLBACK_FORBIDDEN`.

## What the patch does

- Mint returns only a native `b2_upload_file` URL + authorization token (`mode: b2_native`).
- Rejects S3/presigned-looking URLs even if B2 handed one back.
- If native mint cannot be obtained: **503** `{ "error": "B2_UPLOAD_URL_UNAVAILABLE" }` — never an S3 URL.
- Optional `B2_BUCKET_ID` so native `b2_get_upload_url` does not depend on `list_buckets`.

## Apply on CM_Deploy

```bash
cd CM_Deploy
git checkout -b cursor/native-b2-mint-only-3fb3
git apply path/to/USIS_CRM/docs/patches/cm-deploy-native-b2-mint.patch
```

## Render env (service `usis-cm`) after merge

Already required:

| Variable | Purpose |
|----------|---------|
| `B2_APPLICATION_KEY_ID` | B2 keyID |
| `B2_APPLICATION_KEY` | B2 applicationKey (secret) |
| `B2_BUCKET_NAME` | `USIS-construction-docs` |
| `B2_ENDPOINT` | S3 endpoint, e.g. `https://s3.us-west-004.backblazeb2.com` |
| `B2_PREFIX` | `prod/usis-cm` |

Recommended after this change:

| Variable | Purpose |
|----------|---------|
| `B2_BUCKET_ID` | Bucket **id** from B2 bucket settings (not the name). Helps native mint if the app key cannot list buckets. |

No keys belong in git. Auto-deploy on `CM_Deploy` `main` is enough once the patch is merged; add `B2_BUCKET_ID` in the Render dashboard if native 503s persist.

## Verify on Render (not localhost)

1. Deploy `CM_Deploy` with the patch.
2. From desktop 0.1.202, queue sheets for estimate **26080** (or any Palisades job).
3. Mint JSON `upload.url` must contain `b2_upload_file` and must **not** contain `X-Amz-` or `s3.us-west-004`.
4. PDF bytes POST from the PC to that B2 pod URL, then `POST /api/v1/drawings/<id>/ack-file`.
5. If mint cannot reach B2, desktop should show `B2_UPLOAD_URL_UNAVAILABLE` (HTTP 503), not `S3_FALLBACK_FORBIDDEN`.
