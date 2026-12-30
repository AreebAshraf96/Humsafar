# Private driver photo and document checks

Humsafar's self-hosted service compares supplied photos, reads labelled English licence fields and checks image quality. The app can accept complete checks automatically. These checks do not query a government registry, authenticate a licence, detect liveness or guarantee identity.

## Service contract

`POST /verify` takes multipart JPEG, PNG or WebP `licence` and `selfie` files (each at most 5 MB), `countryCode=PK`, `region=Sindh` and optional `declaredName` (100 characters maximum). A server-only bearer key is required.

The bounded response contains:

- `faceMatchStatus`: match, no_match, no_face, multiple_faces or uncertain.
- `faceMatchScore`: cosine similarity, not a probability; null without a face.
- `documentChecks.state`: passed, review_required or unavailable.
- `expiryDate`, `expiryStatus`, `nameStatus`, `licenceNumberPresent`.
- `documentTypeStatus`: recognized, unrecognized or sample. Recognition identifies readable layout text, not authenticity.
- `ocrConfidence`, image `quality` flags and descriptive `reasons`.

Raw OCR transcripts, printed names, licence numbers and face embeddings are not returned or persisted in automated metadata. Original photos remain private.

## App decision policy

The trusted app server requires all evidence before automatic approval: a recognized Pakistan/Sindh layout, a confident exact name match, a readable number, an unambiguous labelled current expiry, clear images and a confident face match. Impossible dates and incomplete or old model responses cannot approve. Birth and issue dates never substitute for expiry. Regional day/month/year interpretation requires Pakistan/Sindh text in the image.

Successful checks save `approved`, the parsed expiry, a policy version and `authenticityVerified: false`. Expired, mismatched or unreadable submissions save `action_required` with a specific correction. Service outages stay pending and offer retry without requiring new photos. Users can correct their name or replace just one image while preserving the other private image.

Earlier human reviews are never automatically reversed. Status writes compare the pending state, submission timestamp and both image paths, preserving concurrent human decisions and newer submissions. Driver permissions still require approved status and a current expiry in the database.

`DRIVER_VERIFICATION_AUTO_APPROVE=false` disables automatic acceptance. `DRIVER_VERIFICATION_OCR_MIN_CONFIDENCE` defaults to 0.90 and cannot be lowered for acceptance. `DRIVER_VERIFICATION_FACE_MIN_SCORE` defaults to 0.383; the face service also applies an uncertainty band. These defaults are not a population-specific accuracy validation. Evaluate representative consented documents, spoofing, error rates and liveness before public deployment.

## Local operation

Run `npm run verification:setup`, then `npm run verification:start` from the project folder. Keep that terminal open alongside `npm run dev`. `/health` reports model status and `documentReading: ready` or `unavailable`.

Ignored `.env.local` needs a Supabase server key, model URL and model key. Local URL: `http://127.0.0.1:8000/verify`. Production requires a service behind HTTPS; localhost points at the deployed host, not the developer's PC. Never prefix server secrets with `NEXT_PUBLIC_`.

Photo/comparison metadata follows the existing retention purge lifecycle. Confirmed expiry remains available to enforce permissions after images expire. See `verification-model/README.md` for setup and model licences.
