// InterviewScreen — converted from the Honu design canvas (Interview.dc.html).
// Inline styles mirror the design exactly; see DESIGN.md for the tokens they use.
import React from 'react';
import { api } from '../api';
import { loadVoiceSdk } from '../voice';
import './InterviewScreen.css';

class InterviewScreen extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      t: 0, muted: false, cam: false, captions: true, tab: 'T', turns: [],
      question: null, draftAnswer: '', draftSequence: -1, reviewing: false, finishPending: false, finishError: '',
      agentState: '', userState: '', status: 'connecting', error: '', resumeText: '',
      ending: false, audioBlocked: false,
    };
    this.audio = new Map();
    this.camera = React.createRef();
    this.exitDialog = React.createRef();
    this.transcript = React.createRef();
    this.followTranscript = true;
    this.topic = 'honu.interview';
  }

  componentDidMount() {
    this.warnOnLeave = event => {
      if (this.room && !this.ending && this.state.status === 'live') event.preventDefault();
    };
    window.addEventListener('beforeunload', this.warnOnLeave);
    const generation = Symbol();
    this.generation = generation;
    queueMicrotask(() => {
      if (this.generation === generation) this.connect(generation);
    });
  }

  componentWillUnmount() {
    window.removeEventListener('beforeunload', this.warnOnLeave);
    this.generation = null;
    clearInterval(this.timer);
    clearTimeout(this.joinTimeout);
    this.resumeController?.abort();
    this.room?.disconnect().catch(() => {});
    this.detachAudio();
    this.cameraStream?.getTracks().forEach(track => track.stop());
  }

  componentDidUpdate(_props, previous) {
    const transcript = this.transcript.current;
    if (!transcript || !this.followTranscript) return;
    if (previous.turns !== this.state.turns || previous.draftAnswer !== this.state.draftAnswer || previous.tab !== this.state.tab) {
      transcript.scrollTop = transcript.scrollHeight;
    }
  }

  async connect(generation) {
    const { url, token, deviceId } = this.props.interview;
    this.resumeController = new AbortController();
    api('/resumes/' + this.props.resume.id, undefined, this.resumeController.signal)
      .then(record => {
        if (this.generation === generation) this.setState({ resumeText: record.text });
      }).catch(error => {
        if (this.generation === generation && error.name !== 'AbortError') this.setState({ resumeError: error.message });
      });

    try {
      const { Room, RoomEvent } = await loadVoiceSdk();
      if (this.generation !== generation || this.ending) return;
      const room = this.room = new Room({ audioCaptureDefaults: deviceId ? { deviceId } : {} });
      room.on(RoomEvent.TrackSubscribed, track => {
        if (track.kind !== 'audio' || this.ending) return;
        const element = track.attach();
        this.audio.set(track, element);
        document.body.append(element);
      });
      room.on(RoomEvent.TrackUnsubscribed, track => this.detachAudio(track));
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => this.setState({ audioBlocked: !room.canPlaybackAudio }));
      room.on(RoomEvent.DataReceived, (bytes, participant, _kind, topic) => {
        if (this.ending || !participant || topic !== this.topic) return;
        try {
          this.receive(JSON.parse(new TextDecoder().decode(bytes)), participant.identity);
        } catch {
          this.setState({ error: 'An interview update could not be read.' });
        }
      });
      room.on(RoomEvent.Reconnecting, () => this.setState({ status: 'reconnecting' }));
      room.on(RoomEvent.Reconnected, () => this.syncProgress(generation));
      room.on(RoomEvent.ParticipantDisconnected, participant => {
        if (participant.identity === this.worker && !this.ending) {
          this.setState({ status: 'disconnected', error: 'Honu left the room. End the interview to review saved answers.' });
        }
      });
      room.on(RoomEvent.Disconnected, () => {
        if (this.generation === generation && !this.ending) {
          this.setState({ status: 'disconnected', error: 'The audio connection closed. End the interview to review saved answers.' });
        }
      });
      await room.connect(url, token);
      if (this.generation !== generation || this.ending) return void room.disconnect();
      await room.localParticipant.setMicrophoneEnabled(true);
      if (this.generation !== generation || this.ending) return void room.disconnect();
      this.setState(state => ({ audioBlocked: !room.canPlaybackAudio, ...(state.question ? {} : { status: 'waiting' }) }));
      this.joinTimeout = setTimeout(async () => {
        if (!this.state.question && !this.state.error && !this.ending) {
          await this.syncProgress(generation);
        }
      }, 25_000);
      if (this.props.interview.cam) this.toggleCamera();
    } catch (error) {
      if (this.generation === generation && !this.ending) {
        await this.room?.disconnect().catch(() => {});
        this.setState({ status: 'disconnected', error: error.name === 'NotAllowedError' ? 'Microphone access was denied. Allow it in your browser, then return to setup.' : 'The interview connection failed. End this session and try again from setup.' });
      }
    }
  }

  async syncProgress(generation) {
    try {
      const progress = await api('/interviews/' + this.props.interview.id + '/progress');
      if (this.generation !== generation || this.ending) return;
      if (progress.ended) return this.end();
      for (const answer of progress.answers) {
        this.receive({ kind: 'history', ...answer }, progress.worker);
      }
      if (progress.question && (progress.worker || this.worker)) {
        this.receive({ kind: 'question', ...progress.question }, progress.worker || this.worker);
      } else if (!this.state.question) {
        this.setState({ status: 'waiting', error: 'Honu hasn’t delivered the first question. End this session and try again from setup.' });
      }
    } catch {
      if (this.generation === generation && !this.ending) this.setState({ error: 'Couldn’t restore the interview. End this session to review saved answers.' });
    }
  }

  receive(message, identity) {
    if (message.kind === 'complete') {
      this.end();
    } else if (message.kind === 'question') {
      const { index, text, quote } = message;
      this.worker = identity;
      if (!this.startedAt) {
        this.startedAt = Date.now();
        this.timer = setInterval(() => this.setState({ t: Math.floor((Date.now() - this.startedAt) / 1000) }), 1000);
      }
      clearTimeout(this.joinTimeout);
      this.setState(state => state.question?.index > index ? null : ({
        status: 'live', error: '', question: { index, text, quote },
        draftAnswer: state.question?.index === index ? state.draftAnswer : '',
        draftSequence: state.question?.index === index ? state.draftSequence : -1,
        finishError: '', reviewing: false,
        turns: state.turns.some(turn => turn.who === 'HONU' && turn.index === index)
          ? state.turns : [...state.turns, { who: 'HONU', text, index }],
      }));
    } else if (message.kind === 'draft') {
      this.setState(state => {
        const sequence = message.sequence ?? state.draftSequence + 1;
        if (state.question?.index !== message.index || sequence <= state.draftSequence ||
            state.turns.some(turn => turn.who === 'YOU' && turn.index === message.index)) return null;
        return { draftAnswer: message.text, draftSequence: sequence, reviewing: Boolean(message.reviewing) };
      });
    } else if (message.kind === 'answer' || message.kind === 'history') {
      this.setState(state => {
        if (state.turns.some(turn => turn.who === 'YOU' && turn.index === message.index)) return null;
        const next = state.turns.findIndex(turn => turn.index > message.index);
        const insertAt = next < 0 ? state.turns.length : next;
        const missingQuestion = message.kind === 'history' && !state.turns.some(turn => turn.index === message.index && turn.who === 'HONU');
        const additions = missingQuestion ? [{ who: 'HONU', text: message.question, index: message.index }] : [];
        additions.push({ who: 'YOU', text: message.text, index: message.index });
        return {
          ...(state.question?.index === message.index ? { draftAnswer: '', finishError: '', reviewing: false } : {}),
          turns: [...state.turns.slice(0, insertAt), ...additions, ...state.turns.slice(insertAt)],
        };
      });
    } else if (message.kind === 'state') {
      this.setState({ agentState: message.state });
    } else if (message.kind === 'user') {
      this.setState({ userState: message.state });
    } else if (message.kind === 'save-error') {
      this.setState(state => state.question?.index === message.index ? { finishError: message.text } : null);
    } else if (message.kind === 'error') {
      this.setState({ status: 'disconnected', error: message.text });
    }
  }

  detachAudio(track) {
    const tracks = track ? [track] : [...this.audio.keys()];
    for (const current of tracks) {
      current.detach();
      this.audio.get(current)?.remove();
      this.audio.delete(current);
    }
  }

  async updateMicrophone() {
    if (this.changingMic || this.ending || this.state.status !== 'live') return;
    this.changingMic = true;
    const muted = !this.state.muted;
    try {
      await this.room.localParticipant.setMicrophoneEnabled(!muted);
      if (this.generation && !this.ending) this.setState({ muted });
    } catch {
      if (this.generation && !this.ending) this.setState({ error: 'The microphone could not be changed.' });
    } finally {
      this.changingMic = false;
    }
  }

  async toggleCamera() {
    if (this.changingCamera || this.ending) return;
    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach(track => track.stop());
      this.cameraStream = null;
      this.setState({ cam: false });
      return;
    }
    this.changingCamera = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (!this.generation || this.ending) return stream.getTracks().forEach(track => track.stop());
      this.cameraStream = stream;
      this.setState({ cam: true }, () => {
        if (this.camera.current) this.camera.current.srcObject = stream;
      });
    } catch {
      if (this.generation && !this.ending) this.setState({ error: 'Camera preview is unavailable. You can continue by voice.' });
    } finally {
      this.changingCamera = false;
    }
  }

  async repeat() {
    if (!this.worker || this.ending || this.repeating || !this.state.question) return;
    this.repeating = true;
    this.setState({ repeatPending: true, error: '' });
    try {
      await this.room.localParticipant.performRpc({
        destinationIdentity: this.worker, method: 'honu.repeat-question',
        payload: String(this.state.question.index), responseTimeout: 10_000,
      });
    } catch (error) {
      if (this.generation && !this.ending) this.setState({ error: error.code === 2409 ? error.message : 'The question could not be replayed. Try again.' });
    } finally {
      this.repeating = false;
      if (this.generation && !this.ending) this.setState({ repeatPending: false });
    }
  }

  async finishAnswer() {
    const { question, draftAnswer } = this.state;
    if (!this.worker || this.ending || !question || !draftAnswer || this.finishInFlight) return;
    this.finishInFlight = true;
    this.setState({ finishPending: true, finishError: '' });
    try {
      const receipt = await this.room.localParticipant.performRpc({
        destinationIdentity: this.worker,
        method: 'honu.finish-answer',
        payload: String(question.index),
        responseTimeout: 20_000,
      });
      const { index, text } = JSON.parse(receipt);
      if (index !== question.index || typeof text !== 'string') throw new Error('Invalid answer receipt');
      if (this.generation && !this.ending) this.receive({ kind: 'answer', index, text }, this.worker);
      return true;
    } catch (error) {
      if (this.generation && !this.ending && this.state.question?.index === question.index && this.state.draftAnswer) {
        this.setState({ finishError: error.code >= 2000 ? error.message : 'Honu did not confirm your answer. Try again.' });
      }
    } finally {
      this.finishInFlight = false;
      if (this.generation && !this.ending) this.setState({ finishPending: false });
    }
  }

  async end() {
    if (this.ending) return;
    this.exitDialog.current?.close();
    this.ending = true;
    clearInterval(this.timer);
    this.setState({ ending: true, error: '', status: 'ending' });
    this.room?.disconnect().catch(() => {});
    this.detachAudio();
    this.cameraStream?.getTracks().forEach(track => track.stop());
    this.cameraStream = null;
    try {
      const result = await api('/interviews/' + this.props.interview.id + '/finish', {});
      if (this.generation) this.props.finish(result);
    } catch (error) {
      this.ending = false;
      if (this.generation) this.setState({ ending: false, status: 'finished', error: error.message });
    }
  }

  face(open) {
    const m = [['LLLLDLLLLDLLLL','LLLLLDDDDLLLLL'], ['LLLLDDDDDDLLLL','LLLLLDDDDLLLLL'], ['LLLLLDDDDLLLLL','LLLLLLDDLLLLLL']][open];
    const map = ['....LLLLLL....','..LLLLLLLLLL..','.LLLLLLLLLLLL.','.LLLLLLLLLLLL.','LLLDDLLLLDDLLL','LLLDDLLLLDDLLL','LLLLLLLLLLLLLL','LOOLLLLLLLLOOL', m[0], m[1],'.LLLLLLLLLLLL.','.LLLLLLLLLLLL.','..LLLLLLLLLL..','....LLLLLL....'];
    const chars = 't%S;:o'; const out = []; let k = 3;
    map.forEach((row, y) => row.split('').forEach((v, x) => {
      if (v === '.') return; k = (k * 31 + 7) % 97;
      const bg = v === 'L' ? (k % 5 === 0 ? '#F5C400' : '#FFD23F') : v === 'D' ? '#111111' : '#D93A0E';
      out.push({ x: x * 22, y: y * 22, bg, ink: v === 'D' ? '#111111' : 'rgba(14,14,12,0.4)', ch: v === 'D' ? '' : chars[k % chars.length] });
    }));
    return out;
  }
  renderVals() {
    const { t, muted, cam, captions, tab, turns, question, agentState, userState, status } = this.state;
    const phase = status !== 'live' ? status : agentState === 'speaking' ? 'speaking'
      : muted ? 'muted' : userState === 'speaking' ? 'you' : this.state.reviewing || agentState === 'thinking' ? 'thinking' : 'listening';
    const labels = {
      speaking: 'Honu is speaking', listening: 'Listening to you', you: 'You’re speaking',
      thinking: 'Reviewing your answer', muted: 'Microphone muted', connecting: 'Connecting…',
      waiting: 'Waiting for Honu', reconnecting: 'Reconnecting…', disconnected: 'Connection interrupted',
      ending: 'Preparing feedback…', finished: 'Interview ended',
    };
    const phaseInk = phase === 'speaking' ? '#243bbc' : ['disconnected', 'muted'].includes(phase) ? '#993415' : '#4c368c';
    if (!this.faces) this.faces = [this.face(0), this.face(1), this.face(2)];
    return {
      clock: String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'),
      qNum: question ? question.index + 1 : '–', phase, phaseLabel: labels[phase], phaseInk,
      avatar: this.faces[phase === 'speaking' ? t % 3 : 0],
      captions, muted, camOn: cam, selfLabel: muted ? 'You · muted' : 'You',
      selfBorder: phaseInk, canRepeat: status === 'live' && !['speaking', 'thinking'].includes(agentState)
        && Boolean(question) && !this.state.finishPending && !this.state.repeatPending,
      refText: question?.quote,
      tabT: tab === 'T', tabR: tab === 'R',
      tabTBg: tab === 'T' ? '#111111' : 'transparent', tabTInk: tab === 'T' ? '#FFFFFF' : '#55554F',
      tabRBg: tab === 'R' ? '#111111' : 'transparent', tabRInk: tab === 'R' ? '#FFFFFF' : '#55554F',
      showT: () => { this.followTranscript = true; this.setState({ tab: 'T' }); },
      showR: () => this.setState({ tab: 'R' }),
      turns: turns.map((m, i) => ({ ...m, ink: m.who === 'HONU' ? '#2B4CFF' : '#5B3CE6', op: i === turns.length - 1 ? 1 : 0.7 })),

    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', fontFamily: '\'Archivo\', system-ui, sans-serif', color: '#111111', background: '#FAFAF7' }}>

        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', padding: '14px 24px', borderBottom: '1px solid #EDEDE7' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '22px', fontWeight: 600, letterSpacing: '-0.03em' }}>honu</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', height: '28px', padding: '0 10px', borderRadius: '999px', background: 'rgba(255,90,54,0.14)', color: '#D93A0E', font: '700 11px \'JetBrains Mono\', monospace', letterSpacing: '0.08em' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#FF4A1C' }}></span>{v.clock}
            </span>
            <span style={{ font: '500 13px \'JetBrains Mono\', monospace', color: '#55554F' }}>{this.props.interview.options.style} · {this.props.interview.options.minutes} min</span>
          </div>
          <button type="button" disabled={this.state.ending || this.state.finishPending} onClick={() => this.state.status === 'live' ? this.exitDialog.current.showModal() : this.end()} style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '44px', padding: '0 16px', borderRadius: '12px', border: '1.5px solid rgba(255,90,54,0.6)', color: '#D93A0E', textDecoration: 'none', fontSize: '15px', fontWeight: 500, cursor: 'pointer', background: '#fff' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
            {this.state.ending ? 'Preparing feedback…' : this.state.status === 'finished' ? 'Retry feedback' : 'End interview'}
          </button>
        </header>

        {this.state.error && <p className="honu-error interview-notice" role="alert">{this.state.error}</p>}
        {this.state.audioBlocked && <div className="interview-notice">
          <button type="button" onClick={() => this.room?.startAudio().catch(() =>
            this.setState({ error: 'Audio playback is still blocked. Check your browser settings.' }))}>Enable interview audio</button>
        </div>}
        <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: '16px', padding: '16px', boxSizing: 'border-box' }}>

          <section aria-label="Interview stage" className="interview-stage" data-phase={v.phase}>
            <div className="interview-stage__meta">
              <span>{this.state.question ? 'Question ' + v.qNum + ' of ' + this.props.interview.options.count : 'Interview room'}</span>
              <span role="status" className="interview-phase" style={{ color: v.phaseInk }}>{v.phaseLabel}</span>
            </div>
            <div className="interview-prompt">
              <div className="interview-avatar" aria-hidden="true">
                <div>{v.avatar.map((c, i) => <span key={i} className="interview-px"
                  style={{ left: c.x, top: c.y, width: 21, height: 21, background: c.bg, color: c.ink }}>{c.ch}</span>)}</div>
              </div>
              <h1>{this.state.question?.text || (this.state.status === 'disconnected' ? 'Interview interrupted' : 'Joining your interview…')}</h1>
              {v.captions && this.state.draftAnswer && <p className="interview-caption" dir="auto">
                {this.state.draftAnswer.length > 180 ? '…' + this.state.draftAnswer.slice(-180) : this.state.draftAnswer}
              </p>}
            </div>

            {v.camOn && <div className="interview-self" style={{ borderColor: v.selfBorder }}>
              <video ref={this.camera} autoPlay muted playsInline aria-label="Local camera preview" />
              <span>{v.selfLabel}</span>
            </div>}

            <div className="interview-controls">
              {this.state.status === 'live' && <div className="interview-answer-action">
                <p>{v.muted ? 'Unmute to continue answering.' : 'Honu advances after your answer. You can also finish it here.'}</p>
                <button type="button" className="interview-primary" disabled={!this.state.draftAnswer || this.state.finishPending}
                  onClick={() => this.finishAnswer()}>{this.state.finishPending ? 'Finishing…' : 'Finish answer'}</button>
              </div>}
              {this.state.finishError && <p role="alert" className="honu-error">{this.state.finishError}</p>}
              <div className="interview-toolbar" role="group" aria-label="Call controls">
                <button type="button" aria-pressed={v.muted} disabled={this.state.status !== 'live'} onClick={() => this.updateMicrophone()}>
                  {v.muted ? 'Unmute mic' : 'Mute mic'}</button>
                <button type="button" aria-pressed={v.captions} onClick={() => this.setState({ captions: !v.captions })}>Live captions</button>
                <button type="button" aria-pressed={v.camOn} disabled={this.state.ending} onClick={() => this.toggleCamera()}>Camera</button>
                <button type="button" disabled={!v.canRepeat} onClick={() => this.repeat()}>{this.state.repeatPending ? 'Replaying…' : 'Repeat question'}</button>
              </div>
            </div>
          </section>

          <aside style={{ flex: '1 1 360px', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {v.refText && <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '18px', borderRadius: '18px', background: 'rgba(143,124,255,0.1)', border: '2px solid #111111', boxShadow: '6px 6px 0 #7B5CFF' }}>
              <span style={{ font: '700 11px \'JetBrains Mono\', monospace', letterSpacing: '0.1em', color: '#5B3CE6' }}>FROM YOUR RESUME</span>
              <span style={{ font: '500 14px/1.5 \'JetBrains Mono\', monospace', color: '#111111' }}>“{v.refText}”</span>
            </div>}

            <div style={{ flex: 1, minHeight: '420px', display: 'flex', flexDirection: 'column', borderRadius: '18px', background: '#FFFFFF', border: '2px solid #111111', overflow: 'hidden' }}>
              <div role="tablist" aria-label="Side panel" style={{ display: 'flex', gap: '6px', padding: '10px', borderBottom: '1px solid #EDEDE7' }}>
                <button type="button" role="tab" aria-selected={v.tabT} onClick={v.showT} style={{ flex: 1, height: '40px', borderRadius: '10px', border: '0', cursor: 'pointer', font: '500 15px \'Archivo\', sans-serif', background: v.tabTBg, color: v.tabTInk }}>Transcript</button>
                <button type="button" role="tab" aria-selected={v.tabR} onClick={v.showR} style={{ flex: 1, height: '40px', borderRadius: '10px', border: '0', cursor: 'pointer', font: '500 15px \'Archivo\', sans-serif', background: v.tabRBg, color: v.tabRInk }}>Your resume</button>
              </div>

              {v.tabT ? (<>
                <ol ref={this.transcript} onScroll={event => {
                  const list = event.currentTarget;
                  this.followTranscript = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
                }} style={{ margin: '0', padding: '16px', listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto', maxHeight: '560px' }}>
                  {!v.turns.length && <li className="interview-empty">The questions and your spoken answers will appear here.</li>}
                  {(v.turns || []).map((m, i3) => (<React.Fragment key={i3}>
                    <li style={{ display: 'flex', flexDirection: 'column', gap: '4px', opacity: m.op }}>
                      <span style={{ font: '700 11px \'JetBrains Mono\', monospace', letterSpacing: '0.08em', color: m.ink }}>{m.who}</span>
                      <span style={{ fontSize: '15px', lineHeight: 1.5, color: '#222222' }}>{m.text}</span>
                    </li>
                  </React.Fragment>))}
                  {this.state.draftAnswer && (
                    <li className="interview-draft">
                      <span>You · live transcript</span>
                      <p>{this.state.draftAnswer}</p>
                    </li>
                  )}
                </ol>
              </>) : null}

              {v.tabR ? (<>
                <div className="interview-resume">
                  <strong>{this.props.resume.name}</strong>
                  <p>{this.state.resumeText || this.state.resumeError || 'Loading resume…'}</p>
                </div>
              </>) : null}
            </div>
          </aside>
        </div>
        <dialog ref={this.exitDialog} className="interview-exit" aria-labelledby="interview-exit-title">
          <h2 id="interview-exit-title">End this interview?</h2>
          <p>{this.state.draftAnswer ? 'Your current answer is still a draft. Finish it to include it in your feedback.' :
            'Your feedback will cover the answers you’ve saved so far.'}</p>
          <div className="interview-toolbar">
            <button type="button" autoFocus onClick={() => this.exitDialog.current.close()}>Keep practicing</button>
            {this.state.draftAnswer && <button type="button" onClick={async () => {
              this.exitDialog.current.close();
              if (await this.finishAnswer()) this.end();
            }}>Save answer and end</button>}
            <button type="button" onClick={() => this.end()}>{this.state.draftAnswer ? 'End without draft' : 'End interview'}</button>
          </div>
        </dialog>
      </div>
    );
  }
}

export default InterviewScreen;
