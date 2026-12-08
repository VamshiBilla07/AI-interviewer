# Honu follow-up spec

This is the handoff for the next release after `01-init.md`. The paid product is a resume-based voice interview. A candidate should be able to hear the question, see what Honu heard, correct a missed turn, and leave with a transcript and feedback worth keeping.

## Resume upload, critique, and rewrites

- Accept PDF, DOC, and DOCX up to 5 MB. Explain how to recover from an unreadable scan or locked document. With Spaces enabled, use a private temporary upload and remove the object after extraction. The temporary upload policy expires after five minutes.
- An early roast request failed when the model returned incomplete output. Give it numbered source excerpts, validate its structured response, and retry malformed output within the original deadline. A critique must point to a real excerpt and include an actionable fix.
- Long passages from the resume once appeared as navigation labels and overlapped other controls. Use short section names for navigation and display quoted source text in wrapping content areas. Check with long project titles and paragraphs at phone widths.
- Keep the rewrite review and document preview side by side on desktop. On mobile, give each its own view. Trying a rewrite should highlight its location. Accepting, skipping, undoing, and changing layout should survive a refresh in the same tab.
- Export a selectable-text PDF built from the complete extracted resume plus accepted edits. Preserve untouched content and reject overlapping edits. Modern, Classic, and Compact use shared document and layout definitions for preview and export. Rebuilding the document changes the uploaded typography and pagination. Include complex-script copy/paste and multi-page wrapping in export tests.
- Use real terms from the resume on the loading screen. Respect reduced motion on the landing page and during navigation. The final landing design omits the expandable â€œHow Honu uses your resumeâ€ section.

## Voice interview

LiveKit Cloud hosts the room. Honuâ€™s Python worker is a separate process that joins it, runs speech detection, and talks to the API. A healthy HTTP server alone cannot deliver an interview. The worker must register with LiveKit and reach the API at `HONU_API_URL`. Setup should wait for the workerâ€™s readiness signal and give candidates a retry if it fails.

| Candidate experience | Behavior to preserve |
| --- | --- |
| Getting ready | Test the selected microphone with an input meter and play a speaker test. Camera preview is optional and stays local. Use the selected role, style, and duration in the question plan. |
| Speaking | Deepgram interim results replace the current partial text in place. Use a question index and increasing sequence number so late packets cannot replace newer words. Keep the current prompt and Finish answer within reach on a phone. |
| Pausing | The first version advanced on a mic check and on a trailing â€œand thenâ€. The next version could wait indefinitely. Combine Silero voice activity, semantic turn detection, and a bounded transcript check. Hold obvious unfinished thoughts. Accept short substantive answers and explicit passes. If speech resumes during assessment, keep both fragments together. |
| Finishing or repeating | Finish answer and Repeat question use acknowledged LiveKit RPCs scoped to the candidate and current question. Flush the recognizer before saving the final words. Repeating preserves the draft. Serialize automatic and manual completion so a double click or late acknowledgement saves once. |
| Losing the connection | Restore the current question and saved answers on reconnect. A failed save leaves a retryable draft. After a full refresh, offer to review the answers already saved on the API. |
| Leaving | Offer to save a draft before ending. Show the transcript even when feedback generation fails, and allow a feedback retry. Keep the latest report in the tab and offer print or PDF export. |

The current endpointing window is 1.15â€“3.2 seconds, followed when needed by a transcript assessment bounded at 2.2 seconds. `HONU_ANSWER_CHECK_MODEL` selects that model independently of question planning. Use real microphone sessions with short answers, thinking pauses, technical names, and ordinary room noise before tuning these values again.

## Payments and recovery

- Packages are â‚¹49 for one interview and â‚¹499 for twenty. `HONU_FREE_INTERVIEWS=true` bypasses checkout and deductions on the server for testing. Restart the API after changing it.
- Check that the browser can retain the wallet cookie before opening checkout. Verify the order, amount, currency, signature, and captured payment. Checkout confirmation and a redelivered webhook must grant the purchase exactly once.
- Reserve a credit at setup and consume it on the first saved answer. An empty, failed, or abandoned call should release its reservation. Exercise both paths against the same one-credit wallet.
- Keep the SQLite credit ledger on persistent storage. Credits belong to the browser wallet. Clearing cookies or switching browsers affects access. Active interviews and resumes live in one API process for up to two hours, so drain calls before a restart. Cross-device wallets and sessions that survive API restarts would require additional persistence.
- Keep runtime credentials in the deployment secret store or local environment. Commit only the blank credential template. Rotate the live payment credential shared during development before collecting payments.

## Release evidence and remaining checks

The frontend production build, four API journeys, and five worker tests passed during the release review. The checks covered real document extraction and PDF export, simulated voice turns and RPCs, feedback retries, and payment idempotency with simulated provider responses. All three sample PDF layouts were rendered and visually reviewed.

Before enabling paid access on the release host:

1. Run the commands in the [release checklist](README.md#release-checks). Run the dependency advisory scan with network access.
2. On the deployed HTTPS origin, upload a synthetic resume, accept one rewrite, and inspect the downloaded PDF. Check the review layout on a phone.
3. Complete a real voice interview. Verify interim captions, a mid-thought pause, a short final answer, mute, repeat, manual finish, a brief disconnect, and the final transcript after refresh. The development sandbox could not exercise the live browser or speech providers.
4. Configure a Dodo test-mode webhook and complete a test purchase. Verify delivery after closing checkout, duplicate webhook handling, release of an unused credit, and one deduction after the first saved answer. The release review used simulated payment capture. The local setup had free mode enabled and no webhook signing secret configured.

