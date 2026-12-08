import asyncio
import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import aiohttp

from answer_checks import transcript_action
from interviewer import Interviewer


class VoiceTurnTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        plan = {"identity": "candidate", "questions": [{"text": "Describe the project."}, {"text": "What changed?"}]}
        self.agent = Interviewer(None, plan, MagicMock(), "/worker", None)
        self.agent._activity = MagicMock()
        self.agent.http.post.return_value.__aenter__.return_value = MagicMock(spec=aiohttp.ClientResponse)
        self.agent.session.user_state = "listening"
        self.agent.speech = MagicMock()
        self.agent.speech.done.return_value = True
        self.agent.active = True
        self.agent.send = AsyncMock()
        self.agent.ask = AsyncMock()
        self.rpc = SimpleNamespace(caller_identity="candidate", payload="0")

    async def test_live_draft_and_manual_finish(self):
        self.agent.update_transcript(SimpleNamespace(transcript="I tested", is_final=False))
        await asyncio.sleep(0)
        self.agent.send.assert_awaited_with("draft", index=0, text="I tested", sequence=1, reviewing=False)
        self.agent.session.commit_user_turn = AsyncMock(return_value="I tested the cache.")
        first, second = await asyncio.gather(self.agent.finish_answer(self.rpc), self.agent.finish_answer(self.rpc))
        self.assertEqual(json.loads(first), {"index": 0, "text": "I tested the cache."})
        self.assertEqual(second, first)
        self.agent.http.post.assert_called_once()
        self.agent.ask.assert_awaited_once()

    async def test_speech_resuming_during_review_keeps_both_fragments(self):
        async def resume(_):
            self.agent.speech_revision += 1
            return "complete"

        self.agent.assess_answer = resume
        await self.agent.handle_turn("I measured the response time.")
        self.agent.http.post.assert_not_called()
        self.agent.assess_answer = AsyncMock(return_value="complete")
        await self.agent.handle_turn("Then I added caching.")
        self.assertEqual(self.agent.last_saved_answer, "I measured the response time. Then I added caching.")

    async def test_failed_save_retains_draft_for_retry(self):
        self.agent.http.post.side_effect = aiohttp.ClientConnectionError()
        self.assertFalse(await self.agent.save_answer("I added caching."))
        self.assertTrue(self.agent.active)
        self.assertEqual(self.agent.draft_text(), "I added caching.")
        self.agent.http.post.side_effect = None
        receipt = await self.agent.finish_answer(self.rpc)
        self.assertEqual(json.loads(receipt)["text"], "I added caching.")
        self.agent.ask.assert_awaited_once()

    async def test_mic_checks_and_trailing_fragment(self):
        self.assertEqual(transcript_action("Yes. Hello. Hello."), "ignore")
        await self.agent.handle_turn("I started by profiling and then")
        self.agent.http.post.assert_not_called()
        self.assertEqual(self.agent.draft_text(), "I started by profiling and then")
        await self.agent.handle_turn("Next question")
        self.assertEqual(self.agent.last_saved_answer, "I started by profiling and then")

    async def test_repeat_preserves_live_answer(self):
        self.agent.interim_transcript = "I used"
        self.agent.session.commit_user_turn = AsyncMock(return_value="I used Redis.")
        self.assertEqual(await self.agent.repeat_question(self.rpc), "ok")
        self.agent.ask.assert_awaited_once_with(repeat=True)
        self.assertEqual(self.agent.draft_text(), "I used Redis.")
        self.agent.http.post.assert_not_called()
