# Honu

Honu accepts PDF, DOC, and DOCX resumes up to 5 MB. It can roast the uploaded resume, suggest rewrites you can accept or skip, and run a voice mock interview. The revised resume downloads as a selectable-text PDF laid out from the original resume text and accepted rewrites. The interview provides a transcript and feedback based on your completed answers.

The React frontend is adapted from the supplied Honu screens. The Node API uses OpenRouter for analysis, interview questions, and feedback. The Python LiveKit worker uses Deepgram for transcription and ElevenLabs for speech. Camera preview stays in the browser.

## Run locally

Use Node.js 22.13 or newer and Python 3.11â€“3.13. Run the commands from this directory.

```sh
npm --prefix frontend ci
npm --prefix backend ci
```

Copy `.env.example` to `.env` and set the OpenRouter key. For voice interviews, also set the LiveKit, Deepgram, and ElevenLabs credentials. The API and worker read `.env` in this directory and use `../.env` for settings missing from it. Environment variables take precedence. Use `HONU_ENV_FILE` to select a different worker file.

Start the API and frontend in separate terminals.

```sh
node backend/server.mjs
npm --prefix frontend run dev
```

Start the interviewer in a separate terminal. The launcher creates the Python virtual environment, installs missing worker dependencies, and downloads the required models.

```sh
npm --prefix backend run voice
```

Keep the worker terminal open and wait for LiveKit registration before clicking Start interview. The launcher leaves an already-running API alone. If you use a custom API address, set `HONU_API_URL` in the worker environment. If the setup screen reports that the worker could not initialize, check the worker terminal for the startup error.

Voice interviews advance automatically after a completed answer. If the transcript shows an answer is still in progress, you can say â€œnext questionâ€ or click **Finish answer**. `HONU_ANSWER_CHECK_MODEL` selects the transcript-checking model.

Open the URL printed by Vite. The frontend also builds with `npm --prefix frontend run build`. Once built, the API serves it on port 8787. Microphone access requires localhost or HTTPS.

## Interview payments

Dodo Payments hosts checkout. Create two one-time INR products in the Dodo dashboard: one interview for ₹49 and 20 interviews for ₹499. Put their product IDs in `DODO_PRODUCT_SINGLE` and `DODO_PRODUCT_BUNDLE`. Keep the product prices in Dodo in sync with those displayed amounts.

Set `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, and `DODO_PAYMENTS_ENVIRONMENT=test_mode`. During local development, use Dodo test-mode credentials. Configure a webhook endpoint at `/api/billing/webhook` and subscribe to `payment.succeeded`. The local server verifies the signed raw webhook and grants credits once. For local payment tests, forward Dodo test webhooks to the server using the Dodo CLI or a public HTTPS tunnel.

The local interview-credit ledger is stored in `.data/credits.sqlite`. Keep this file on persistent storage in deployments. `HONU_BILLING_DB` can override its path. Credits are linked to an HTTP-only browser cookie. Setup reserves one credit; the first saved answer consumes it. Ending before saving an answer releases the reservation.
## DigitalOcean Spaces

Set `RESUME_STORAGE=spaces`, the non-CDN bucket origin such as `https://bucket.nyc3.digitaloceanspaces.com`, and both parts of a Spaces access key. `DO_SPACES_API_KEY` can supply the secret when `DO_SPACES_SECRET_ACCESS_KEY` is empty. Set a bucket CORS rule allowing `POST` from the frontend origin. Add a lifecycle expiration rule for the `temporary-resumes/` prefix to remove abandoned uploads.

The API gives the browser a five-minute upload policy for a private object and deletes the object after extraction. The API keeps extracted text, generated results, and interview answers in memory for up to two hours. Run one API process for this implementation. Restarting it clears those sessions. The current tab retains the latest upload reference, rewrite decisions, selected layout, and latest interview report. Candidates can print or save the report as a PDF. A refreshed call can retrieve already-saved answers while the API session exists.

- [Spaces CORS setup](https://docs.digitalocean.com/products/spaces/how-to/configure-cors/)
- [LiveKit agent dispatch](https://docs.livekit.io/agents/server/agent-dispatch/)

## Release checks

Run these from the project directory after installing dependencies.

```sh
npm --prefix frontend run build
npm --prefix backend test
.venv/bin/python -m unittest discover -s worker -p 'test_*.py'
```

Serve the build and API on the same HTTPS origin. Run the API with persistent storage for its credit ledger, and keep a separate worker process running with `NODE_ENV=production npm --prefix backend run voice`. That starts LiveKit's production worker. Set `HONU_API_URL` to the API address reachable **from the worker**. Finish active interviews before restarting the API. If a single reverse proxy fronts the API, configure it to overwrite `X-Real-IP` and set `HONU_PROXY_ADDRESS` to its exact socket address so users have separate rate limits.

On the release host, verify a synthetic resume upload and PDF download, then use headphones and an actual microphone for a complete interview. Check a mid-answer pause, a short finished answer, manual Finish answer, mute/unmute, a brief network interruption, and feedback after refresh. Open the print preview and check that it includes the answer transcript.

For checkout, use Dodo test-mode products and credentials with free interviews disabled. Verify a succeeded payment grants credits once, including after webhook redelivery. Start one interview and end before answering to verify the credit returns. Then save one answer and verify exactly one credit is spent. Use live credentials and disable free interviews on the paid host only after the Dodo account is approved.

