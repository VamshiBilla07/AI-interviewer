import React, { useEffect, useRef, useState } from 'react';

export default function FeedbackScreen({ result, retry }) {
  const { feedback, answered, total } = result;
  const transcript = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function retryFeedback() {
    setBusy(true);
    setError('');
    try { await retry(); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    let closed = [];
    const expand = () => {
      closed = [...(transcript.current?.querySelectorAll('details:not([open])') ?? [])];
      closed.forEach(item => { item.open = true; });
    };
    const restore = () => closed.forEach(item => { item.open = false; });
    window.addEventListener('beforeprint', expand);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', expand);
      window.removeEventListener('afterprint', restore);
    };
  }, []);
  const sections = feedback && [
    ['What worked', feedback.strengths],
    ['What to improve', feedback.improvements],
    ['What to practice next', feedback.nextSteps],
  ];

  return (
    <main className="honu-panel honu-feedback">
      <p className="honu-kicker">AI INTERVIEW · FEEDBACK</p>
      <h1>Interview feedback</h1>
      <p>{answered} of {total} questions answered</p>
      {feedback ? (
        <>
          <p className="honu-score">{feedback.score}<span>/100</span></p>
          <p>{feedback.summary}</p>
          {sections.map(([heading, items]) => (
            <section key={heading}>
              <h2>{heading}</h2>
              <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
            </section>
          ))}
        </>
      ) : result.feedbackPending ? <>
        <p>Your transcript is ready. Honu couldn’t generate feedback this time.</p>
        <div className="honu-actions"><button type="button" disabled={busy} onClick={retryFeedback}>
          {busy ? 'Preparing feedback…' : 'Retry feedback'}
        </button></div>
        {error && <p className="honu-error" role="alert">{error}</p>}
      </> : <p>You ended before saving an answer. No interview credit was used.</p>}
      {result.turns?.length > 0 && <section className="feedback-transcript" ref={transcript}>
        <h2>Your interview transcript</h2>
        {result.turns.map(({ question, answer }, i) => <details key={i}>
          <summary>{i + 1}. {question}</summary>
          <p>{answer}</p>
        </details>)}
      </section>}
      <div className="honu-actions">
        {answered > 0 && <button type="button" onClick={() => window.print()}>Print or save PDF</button>}
        <a href="#/setup">Practice again</a>
        <a href="#/">Back to upload</a>
      </div>
    </main>
  );
}
