# Humsafar private driver verification service

This service provides the `/verify` endpoint used by the Humsafar app. It performs 1:1 face comparison on the server that you operate and sends images to no model API. It does not retain face embeddings after processing. The multipart framework may temporarily spool larger incoming uploads while handling a request; it does not store them as application records. It does not check liveness, prove that a licence is genuine, or guarantee identity.

## What it checks

- OpenCV YuNet checks image orientations and detects at a normalized image size to better handle close-up selfies and small printed licence portraits; OpenCV SFace aligns and compares exactly one face from each image. Extra or missing faces require clearer replacement photos. The returned score is cosine similarity (`-1` to `1`), not a percentage. A review band around the matching threshold reduces automatic decisions near the threshold.
- The app can automatically accept complete photo/detail checks: a confident face match, a recognized English Pakistan/Sindh licence layout, an exact printed-name match, a readable number, a current labelled expiry and clear photos. Unclear or failed checks request a correction with a reason. A service outage stays pending. Earlier human decisions require another human review. These checks do not establish issuing-authority authenticity or liveness.

## Run on Windows for local development

From the Humsafar project folder, in PowerShell:

```powershell
cd verification-model
docker build --no-cache -t humsafar-verification .
$env:DRIVER_VERIFICATION_MODEL_KEY = "paste-a-long-random-secret-here"
docker run --rm -p 8000:8000 -e DRIVER_VERIFICATION_MODEL_KEY=$env:DRIVER_VERIFICATION_MODEL_KEY humsafar-verification
```

Docker Desktop must be installed and running. In a second PowerShell window, check the health route:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

It should return `status: ok`. Set the same secret in the Humsafar `.env.local`:

```dotenv
DRIVER_VERIFICATION_MODEL_URL=http://127.0.0.1:8000/verify
DRIVER_VERIFICATION_MODEL_KEY=the-same-long-random-secret
DRIVER_VERIFICATION_FACE_MIN_SCORE=0.383
```

Restart `npm run dev` after changing `.env.local`. Keep both services running during local verification.

## Deploy with a Vercel-hosted Humsafar app

Do not put `localhost` or `127.0.0.1` in Vercel settings. Those addresses refer to the Vercel function machine, not your PC. Deploy this Docker service to a private server you control, put it behind HTTPS, restrict inbound access where practical, and use a long random bearer key. Then add the service's `https://.../verify` URL and the identical key in Vercel Project Settings → Environment Variables for the environments that need verification. Keep the model URL and model key server-side (no `NEXT_PUBLIC_` prefix), redeploy, and confirm the server logs show no image contents.

Use a private network connection between Vercel and the model server where your hosting setup supports it. Do not expose the unauthenticated service directly to the public internet. Keep `/health` free of secrets or personal data.

## Model files and licenses

The Docker build downloads YuNet and SFace ONNX files from the official OpenCV Zoo. YuNet files in that model directory use MIT; SFace files use Apache 2.0. Preserve the model licenses if redistributing the image. [YuNet model directory](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) · [SFace model directory](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface).

The OpenCV sample cosine threshold is a starting reference and is not validated for Sindh licence portraits and user selfies. The service applies its review margin before returning a match. Automatic acceptance is an app policy, not an independently validated identity guarantee; set `DRIVER_VERIFICATION_AUTO_APPROVE=false` to require human approval. Calibrate the models with consented representative data before a public launch.

## Run and test without Docker (Windows)

From `C:\Users\hp\Documents\ChatGPT\Humsafar`:

```powershell
npm run verification:setup
npm run verification:start
```

Setup creates the isolated Python environment under ignored `work/`, verifies the
model downloads by SHA-256, and creates missing local model settings in ignored
`.env.local`. Existing secrets are preserved. It also downloads two public OpenCV
sample photos for tests; no real driving licence is used. Keep the service terminal
open, then run `npm run dev` in another terminal. The app also needs a Supabase
server key (`SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY`) to save automated
results. New `sb_secret_` keys are sent only in the server-side `apikey` header.

Run the real OpenCV service tests:

```powershell
npm run test:verification-model
```

They exercise valid/invalid images, auth, same/different/multiple/no faces,
rotations, a small portrait on a clearly labelled test card, concurrency and
unavailable-model behavior. They are functional checks, not accuracy calibration
against a representative licence dataset, liveness detection or government checks.

The opt-in `scripts/test-verification-live.mjs --live` uses the configured Supabase
project and local website to create clearly labelled temporary users/documents.
It performs browser upload/resubmission/admin approval/revocation and cleans up
its own fixtures. Its screenshots/report go under ignored
`work/verification-results/`. It must never use an existing user's documents.

## Advisory document checks and photo sources

The local RapidOCR engine reads English labelled name, licence number and expiry
fields. The supplied name is compared as text; no raw OCR transcript, printed name,
licence number, address or birth date is stored in automated results. Only check
outcomes, reasons and the detected expiry are retained with the existing review
record and removed with its automated-result retention purge.

Ambiguous numeric dates, unreadable/unsupported layouts, name differences and
missing fields are flagged for reviewer confirmation. A printed expiry in the
past receives a correction reason. These checks do not query an official licence
registry, establish authenticity or automatically approve/reject driver access.

The driver page offers an in-browser camera preview/capture, a native phone-camera
fallback and an independent file picker without forced capture. Available picker
providers (Photos, Gallery, Files, Google Photos and others) are controlled by the
phone and browser. Browser camera access requires permission and a secure origin
(HTTPS or localhost). A captured photo does not prove liveness.
