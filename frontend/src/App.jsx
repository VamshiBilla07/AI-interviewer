import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { api } from './api';
import LandingScreen from './screens/LandingScreen.jsx';
import RoastScreen from './screens/RoastScreen.jsx';
import ImproveScreen from './screens/ImproveScreen.jsx';
import InterviewSetupScreen from './screens/InterviewSetupScreen.jsx';
import InterviewScreen from './screens/InterviewScreen.jsx';
import FeedbackScreen from './screens/FeedbackScreen.jsx';
import ResumePendingScreen from './screens/ResumePendingScreen.jsx';
import PrepStudioScreen from './screens/PrepStudioScreen.jsx';

const routes = new Set(['#/', '#/roast', '#/improve', '#/setup', '#/interview', '#/feedback', '#/prep']);
const current = () => routes.has(window.location.hash) ? window.location.hash : '#/';
const canTransition = () => typeof document !== 'undefined' && typeof document.startViewTransition === 'function';

function fromTab(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); }
  catch { return null; }
}

function RecoverInterview({ id, finish }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function review() {
    setBusy(true);
    try { finish(await api('/interviews/' + id + '/finish', {})); }
    catch (error) { setError(error.message); setBusy(false); }
  }
  return <main className="honu-panel">
    <h1>Your interview room closed</h1>
    <p>You can still review the answers Honu saved during this session.</p>
    {error && <p className="honu-error" role="alert">{error}</p>}
    <div className="honu-actions">
      <button type="button" disabled={busy} onClick={review}>{busy ? 'Preparing feedback…' : 'Review saved answers'}</button>
      <a href="#/setup">Back to setup</a>
    </div>
  </main>;
}

export function Notice({ heading, message, retry, back = '#/' }) {
  return (
    <main className="honu-panel">
      <h1>{heading}</h1>
      {message && <p role={retry ? 'alert' : 'status'}>{message}</p>}
      <div className="honu-actions">
        {retry && <button type="button" onClick={retry}>Try again</button>}
        <a href={back}>Back</a>
      </div>
    </main>
  );
}

function Results({ resume, kind }) {
  const [result, setResult] = useState(null);
  const [resumeText, setResumeText] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api('/resumes/' + resume.id, undefined, controller.signal)
      .then(record => setResumeText(record.text ?? ''))
      .catch(() => {});
    return () => controller.abort();
  }, [resume.id]);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api('/resumes/' + resume.id + '/' + kind, {}, controller.signal)
      .then(setResult)
      .catch(error => { if (error.name !== 'AbortError') setError(error.message); });
    return () => controller.abort();
  }, [resume.id, kind, attempt]);

  if (!result) return <ResumePendingScreen resume={resume} text={resumeText} kind={kind} error={error}
    retry={() => setAttempt(value => value + 1)} />;
  const Screen = kind === 'roast' ? RoastScreen : ImproveScreen;
  return <div className="honu-content-enter"><Screen resume={resume} result={result} /></div>;
}

export default function App() {
  const [route, setRoute] = useState(current);
  const [resume, setResume] = useState(() => fromTab('honu-resume'));
  const [interview, setInterview] = useState(null);
  const [report, setReport] = useState(() => fromTab('honu-report'));

  function rememberReport(value) {
    setReport(value);
    try { sessionStorage.setItem('honu-report', JSON.stringify(value)); } catch { /* Available in this tab's memory. */ }
  }

  function finish(result) {
    rememberReport({ ...report, result });
    setInterview(null);
    window.location.hash = '#/feedback';
  }

  useEffect(() => {
    const onHash = event => {
      const commit = () => {
        flushSync(() => {
          if (new URL(event.oldURL).hash === '#/interview' && current() !== '#/interview') setInterview(null);
          setRoute(current());
        });
        window.scrollTo(0, 0);
      };
      if (!canTransition() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        commit();
        return;
      }
      const transition = document.startViewTransition(commit);
      transition.ready.catch(() => {});
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function openResume(next, mode) {
    setResume(next);
    setInterview(null);
    try { sessionStorage.setItem('honu-resume', JSON.stringify(next)); } catch { /* In-memory navigation still works. */ }
    window.location.hash = mode === 'interview' ? '#/setup' : '#/' + mode;
  }

  function renderRoute() {
    if (route === '#/') return <LandingScreen recent={resume} report={report} openResume={openResume} />;
    if (route === '#/prep') return <PrepStudioScreen />;
    if (report?.result && (route === '#/feedback' || route === '#/interview' && !interview)) {
      return <FeedbackScreen result={report.result} retry={async () => {
        const result = await api('/interviews/' + report.id + '/finish', {});
        rememberReport({ ...report, result });
        if (result.feedbackPending) throw new Error('Feedback is still unavailable. Try again in a moment.');
      }} />;
    }
    if (!interview && report?.id && (route === '#/feedback' || route === '#/interview')) {
      return <RecoverInterview id={report.id} finish={finish} />;
    }
    if (!resume) return <Notice heading="Upload a resume to get started" />;
    if (route === '#/roast' || route === '#/improve') return <Results key={route + resume.id} resume={resume} kind={route.slice(2)} />;
    if (route === '#/setup') return <InterviewSetupScreen resume={resume} start={options => {
      setInterview(options);
      rememberReport({ id: options.id, name: resume.name });
      window.location.hash = '#/interview';
    }} />;
    if (route === '#/interview' && interview) return <InterviewScreen resume={resume} interview={interview} finish={finish} />;
    return <Notice heading="Set up an interview to continue" back="#/setup" />;
  }

  return <div key={route} className={canTransition() ? undefined : 'honu-content-enter'}>{renderRoute()}</div>;
}
