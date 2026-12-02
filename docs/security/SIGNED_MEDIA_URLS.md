# Signed upload and read URLs for Desmos guide media

Status: implemented on branch `feat/firebase-admin-claims`. Not deployed. Firebase Storage is not enabled
and no Google Cloud or Firebase resource was changed.

## 1. Model

Firebase Storage rules cannot see SATlyPrep sessions, 2FA, the admin access code, Premium entitlement or
exam state. Application-level authorisation therefore lives in the backend, which hands out Google Cloud
Storage **V4 signed URLs**. `storage.rules` denies every client request.

| Action | Who decides | Mechanism |
|---|---|---|
| Upload | Backend: PostgreSQL admin role, valid session, **mandatory** 2FA verified, access code verified | 5-minute signed `PUT` URL for ONE new object |
| Read | Backend: login, Premium entitlement, publication/approval, no active exam containing the question | 10-minute signed `GET` URL |
| Anything else from a client | Nobody | `storage.rules` deny all |

Signed URLs are **bearer credentials**: anyone holding a valid URL can use it until it expires. That is why
they are short-lived, scoped to one object, never stored, and never cached (`Cache-Control: private, no-store`).

## 2. API endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `POST /api/admin/desmos-media/upload-url` | `requireAuth` + `requireAdmin` + strict check (admin role, valid session, 2FA enabled **and** verified, access code verified) | Body `{questionCode, contentType, size}`. Returns `{uploadUrl, headers, objectName, ref, expiresAt, maxBytes}` |
| `POST /api/admin/desmos-media/finalize` | same | Body `{objectName}`. Reads the first 64 bytes, checks the magic bytes match the declared type and size, deletes the object if not (422), clears Firebase download tokens, returns `{ref, previewUrl, ...}` |
| `GET /api/question-bank/questions/:questionId/desmos-guide` | `requireAuth` | Now returns signed read URLs for bucket media (unchanged shape) and adds the exam lock (403 `EXAM_IN_PROGRESS`) |
| `GET /api/admin/questions/:id` | admin | Returns the stable `/media/...` reference plus `desmosMediaPreviewUrl` (signed) for the editor |

## 3. Signed-request controls (verified against `@google-cloud/storage` 8.4 V4 output)

The upload URL signs these headers, so the browser must send them unchanged:

- `content-type`: exactly the validated MIME type (webp, png, jpeg, gif, mp4, webm).
- `x-goog-content-length-range: <size>,<size>`: Cloud Storage rejects any other body length. V4 `PUT` URLs have no
  other size control (a POST policy would also work; the header form was chosen to keep a simple `PUT`).
- `x-goog-if-generation-match: 0`: create-only. If the object exists Cloud Storage answers 412, so nothing can be
  overwritten, even with the same signed URL used twice.

The object name is fixed by the server: `desmos-guides/<slug>-<96 random bits hex>.<ext>`. The path is part of the
signature, so the URL cannot be pointed at another object, folder or bucket. Size limits: images 2 MB, video 20 MB.

`finalize` exists because a signed `PUT` cannot inspect bytes: it is the content check (magic bytes) and the
cleanup step for rejected uploads. Uploads that are never finalized are not referenced by any question, but they
remain in the bucket; add a bucket lifecycle rule (or a periodic job) to delete unreferenced `desmos-guides/` objects.

## 4. Expiration settings

| Setting | Value | Where |
|---|---|---|
| Upload URL lifetime | 300 s | `UPLOAD_URL_TTL_SEC` in `src/server/services/mediaStorage.ts` |
| Read URL lifetime | 600 s | `READ_URL_TTL_SEC` |
| Student guide cache in the browser | 5 min (shorter than the URL lifetime) | `GUIDE_CACHE_TTL_MS` in `DesmosGuideModal.tsx` |

A student whose Premium subscription expires cannot obtain new URLs, but a URL already issued remains valid for
up to 10 minutes. Large videos should finish playing inside that window or be re-requested by reopening the guide.

## 5. Stored references and download tokens

- The database stores `/media/desmos-guides/<name>`, never a token URL or a signed URL.
- Any stored value pointing at our bucket (internal ref, `gs://`, `storage.googleapis.com`, Firebase download-token
  URL, even a previously signed URL) is recognised by `parseMediaRef` and re-signed on read. A legacy token URL is
  therefore never returned to a browser.
- Saving a question in the admin editor normalises the value to the internal reference.
- New uploads never receive a token (signed uploads do not create `firebaseStorageDownloadTokens`), and
  `finalize` also clears the metadata key defensively.
- External links (YouTube, Vimeo, Loom) and the legacy database-served `/api/question-bank/desmos-media/:id` pass through unchanged.
- `/api/question-bank/diagrams/:id` (question diagrams stored in the database) is unchanged and public, as before.
  It also serves diagrams of Premium questions by sequential id: see the remaining risks.

### Migration and revocation plan

The bucket does not exist yet (Storage API disabled), so no Firebase download tokens can exist for objects in it. If
legacy token URLs exist in `questions.desmos_image_url` or `desmos_guide_media_url` (for example pointing at another
bucket created earlier), run, in order:

```
npx tsx scripts/desmos-media-migrate.ts                                   # dry run report (default)
npx tsx scripts/desmos-media-migrate.ts --rewrite-db --confirm satlyprep   # token URLs -> /media/ refs
# wait at least 5 minutes (browser guide cache), then:
npx tsx scripts/desmos-media-migrate.ts --revoke-tokens --confirm satlyprep
```

Order matters: deploy the backend first, rewrite the database, and only then revoke tokens. Revoking tokens kills every
previously issued download-token URL, which cannot be undone for those URLs.

## 6. Storage rules

`storage.rules` is deny-all for reads, writes and listing, for every caller including admins and accounts with an
`admin` claim. Signed URLs use IAM, so they are not blocked. The Admin SDK and service accounts also bypass the rules.
Authorisation no longer depends on Firebase claims at all. The `admin` claim sync from the previous commits is kept
as defence in depth (and for a possible future direct-Firebase feature), but nothing in Storage depends on it.
If you prefer to remove it, delete `adminClaims*.ts`, the two claim scripts and their call sites.

## 7. Google Cloud configuration (not applied)

**Signing service account.** On Cloud Run the app signs with its runtime service account through Application Default
Credentials, calling the IAM `signBlob` API: no private key is stored, mounted or returned. No code change is needed
if the runtime identity is the intended service account.

**IAM roles on the runtime service account** (bucket level unless noted):

| Permission | Needed for | Role |
|---|---|---|
| `iam.serviceAccounts.signBlob` on itself | signing URLs | `roles/iam.serviceAccountTokenCreator` granted to the service account **on itself** (project level works but is broader) |
| `storage.objects.create` | the signed `PUT` (acts as the signer) | included below |
| `storage.objects.get` | signed `GET`, `finalize` read | included below |
| `storage.objects.delete`, `storage.objects.update` | `finalize` cleanup and token clearing, migration | included below |
| `storage.objects.list` | token revocation script | included below |

`roles/storage.objectUser` (bucket level) covers create/get/list/update/delete. Do not grant `allUsers` or
`allAuthenticatedUsers` any role on the bucket, and enable **public access prevention** and **uniform bucket-level
access**. Signed URLs work with public access prevention enforced.

**CORS.** Browser `PUT` uploads to `storage.googleapis.com` are cross-origin: apply `docs/security/gcs-cors.json`
(origin = the production app origin, method `PUT`, response headers `Content-Type`, `x-goog-if-generation-match`,
`x-goog-content-length-range`). Images and videos loaded through `<img>`/`<video>` need no CORS. If the front end ever
`fetch()`es a signed read URL, add method `GET`. Confirm the origin list before applying.

**Content Security Policy.** `img-src`, `media-src` and `connect-src` already allow `https:`, so no change is needed.
Tighten them to `https://storage.googleapis.com` if the policy is narrowed later.

**Bucket name.** `GCS_MEDIA_BUCKET` overrides `storageBucket` from `firebase-applet-config.json`.

## 8. Remaining security risks

1. **Bearer URLs.** A signed read URL can be shared or logged and works for up to 10 minutes. Upload URLs work for 5
   minutes, but only for one object with one exact size and type.
2. **Magic-byte check is partial.** `finalize` verifies the file header, not that the whole file is a well-formed image
   or video. Files are served from `storage.googleapis.com` (a different origin from the app), which limits script impact.
3. **Unfinalized uploads** stay in the bucket until a lifecycle rule removes them.
4. **Database-stored media is authorised by referencing questions** (section 10). Remaining gaps: media embedded in
   text fields not listed there, and cached copies (see section 10).
5. **Exam lock scope.** See section 10: all endpoints that return answers, explanations or Desmos guides are covered.
6. **Existing session model.** Upload authorisation relies on the SATlyPrep session and admin gate. A compromised admin
   session that passed 2FA and the access code can still upload (create-only, typed, size-capped).
7. **Signing availability.** If IAM `signBlob` is unavailable, uploads and Storage-backed guides fail closed (502).
8. **Not tested against real Cloud Storage.** Tests use an offline V4 verifier and the Firebase Storage emulator. The
   enforcement of `x-goog-content-length-range` and `x-goog-if-generation-match` by Cloud Storage itself is documented
   Google behaviour but must be confirmed once with a real throw-away bucket before production use.

## 9. Deployment checklist (not executed)

1. Review and merge this branch.
2. Enable Storage (production mode), create the bucket, set public access prevention and uniform access, budget alert.
3. Grant the roles in section 7 to the runtime service account; apply the CORS file.
4. `firebase deploy --only storage` (deny-all rules).
5. Deploy the backend, then run the migration dry run, `--rewrite-db`, and finally `--revoke-tokens` if any legacy tokens exist.
6. Smoke test with a throw-away object: upload as admin (with 2FA), confirm 412 on a repeated `PUT`, confirm a student on
   an expired subscription gets 402, confirm a direct `GET https://storage.googleapis.com/<bucket>/<object>` without a signature is denied.

## 10. Database-stored media and exam locks (final audit)

### Media-serving endpoints (all)
| Endpoint | Storage | Authorisation now |
|---|---|---|
| `GET /api/question-bank/diagrams/:id` | database | `questionMedia.ts`: allowed only if a referencing question is published + approved and free, or Premium with a current entitlement. Free published diagrams stay public (`public, max-age=3600`, no `immutable`); anything else `private, no-store`. Admins (role + 2FA + access code) get drafts and unreferenced files. |
| `GET /api/question-bank/desmos-media/:id` | database | Same, plus login required, never publicly cached, and withheld while the student has an in-progress exam containing every allowed referencing question. |
| `GET /api/question-bank/questions/:id/desmos-guide` | bucket (signed URLs) | Login, Premium, publication, exam lock (previous commit). |
| `/api/admin/desmos-media/*` | bucket | Admin session + mandatory 2FA + access code (previous commit). |
| `/api/admin/.../diagram upload` (`admin.ts`, writes `question_diagrams`) | database | Unchanged, admin only. |

Every refusal is the same `404 Media not found.` (also for invalid, zero and missing ids), so sequential id enumeration
reveals nothing. Entitlement, publication and exam state are read server-side from the session on every request; query
strings and headers are ignored.

References are found server-side by pattern (`/diagrams/<id>` or `/desmos-media/<id>`, exact id) in: diagram URL,
passage, prompt, explanation and answer-choice texts (diagrams); Desmos image/media URL, guide text and explanation
(Desmos media). A file shared by several questions is served if ANY referencing question is viewable by the caller, so a
Premium or draft sibling never blocks or leaks through a free published use. A file referenced by no question is admin-only.

### Answer, explanation and guide endpoints
The exam lock (cherry-picked from `claude/funny-ritchie-0g62w8` commit 1170794 and unified with this branch) is derived
only from the database: questions of every exam the student has `in_progress` (started within the last 24 hours).
- Practice start and FLASH start refuse explicit exam questions (403 `EXAM_QUESTION_LOCKED`) and skip them in generic sessions.
- Practice `submit`, `reveal`, `explanation`, `desmos-guide`, FLASH `answer` refuse locked questions (covers sessions opened before the exam).
- `GET /bookmarks`, `GET /mistakes` and the FLASH review hide answer keys, explanations and per-choice hints of locked questions.
- Desmos media (`/desmos-media/:id`) is withheld for locked questions; diagrams are not (they belong to the exam itself).
- Restarting a test (`forceNew`) marks the old attempt `abandoned`; attempts older than 24 hours stop locking
  (`EXAM_LOCK_MAX_AGE_MS`), so an abandoned attempt cannot lock questions permanently.
- The exam's own results endpoint blocks in-progress attempts. Admins are exempt.

### Remaining risks
- Browsers and CDNs may keep a free diagram for up to 1 hour after its question is unpublished.
- Pattern matching misses media referenced by unusual URL forms (for example absolute URLs with a different path prefix).
  Such a file would be treated as unreferenced (admin-only), which fails closed.
- Media embedded only in survey/news content (not questions) is not served by these endpoints.
- A student can be locked out of practising an exam's questions for up to 24 hours after an abandoned attempt (until they finish,
  restart it, or the window passes). Admins can end an attempt by marking it `abandoned`.
- No permanent download token is returned by any endpoint reviewed: bucket media uses signed URLs, database media uses
  same-origin URLs.

## 11. Overlap with `claude/funny-ritchie-0g62w8`

That branch also contains `dcb9e27` (V-11), which rewrites the same two media endpoints, `storage.rules` and the Desmos
guide route, plus a different `storage.rules` model (public `get`, email allow-list). This branch supersedes V-11 with a
stricter design (deny-all rules, signed URLs, shared helper `questionMedia.ts`). The two cannot both be merged as-is:
merge this branch first and drop or rebase V-11, or expect conflicts in `questionBank.ts` and `storage.rules`.

## 12. CI

`.github/workflows/ci.yml` runs typecheck, the unit suite with a known-failure baseline
(`scripts/known-test-failures.txt`, fails on any new failure and when a known failure starts passing), the production
build, the Storage emulator tests (`scripts/ci-storage-rules.mjs`, Temurin 21) and the PostgreSQL integration test
(`scripts/ci-sql-integration.mjs`, `postgres:16` service container).
