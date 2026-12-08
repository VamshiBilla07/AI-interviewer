// InterviewSetupScreen â€” converted from the Honu design canvas (Setup.dc.html).
// Inline styles mirror the design exactly; see DESIGN.md for the tokens they use.
import React from 'react';
import { api } from '../api';
import { interviewCheckout } from '../checkout';
import { loadVoiceSdk } from '../voice';
import './InterviewSetupScreen.css';

const pendingPaymentKey = 'honu-pending-payment';
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

class InterviewSetupScreen extends React.Component {
  constructor(props) {
    super(props);
    this.state = { mic: false, micPending: false, role: '', cam: false, sound: false, len: 1, style: 1, level: 0, devices: [], deviceId: '', error: '', busy: false, billing: null, paymentError: '', paymentStatus: '' };
  }

  componentDidMount() {
    this.mounted = true;
    this.loadBilling().then(billing => {
      if (!this.mounted || !billing || billing.freeInterviews) return;
      try {
        this.pendingPayment = JSON.parse(sessionStorage.getItem(pendingPaymentKey));
      } catch { /* Checkout can still verify while the page stays open. */ }
      if (this.pendingPayment && !this.paying) this.buy();
    });
  }

  componentWillUnmount() {
    this.mounted = false;
    clearInterval(this.meterTimer);
    this.micStream?.getTracks().forEach(track => track.stop());
    this.micContext?.close().catch(() => {});
    this.chimeContext?.close().catch(() => {});
  }

  async loadBilling() {
    try {
      const billing = await api('/billing');
      if (this.mounted) this.setState({ billing });
      return billing;
    } catch (error) {
      if (this.mounted) this.setState({ paymentError: error.message });
    }
  }

  async buy(plan) {
    if (this.paying || this.starting || this.state.billing?.freeInterviews) return;
    this.paying = true;
    this.setState({ paymentError: '', paymentStatus: this.pendingPayment ? 'Verifying paymentâ€¦' : 'Opening Dodo Paymentsâ€¦' });
    try {
      const receipt = this.pendingPayment || await interviewCheckout(plan);
      if (!receipt) return;
      this.pendingPayment = receipt;
      try { sessionStorage.setItem(pendingPaymentKey, JSON.stringify(receipt)); } catch { /* Keep the receipt in memory. */ }
      if (this.mounted) this.setState({ paymentStatus: 'Verifying paymentâ€¦' });
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const result = await api('/billing/verify', receipt);
        if (!result.pending) {
          this.pendingPayment = null;
          try { sessionStorage.removeItem(pendingPaymentKey); } catch { /* The balance is saved on the server. */ }
          await this.loadBilling();
          return;
        }
        if (attempt < 5) await new Promise(resolve => setTimeout(resolve, 1_500));
      }
      if (this.mounted) this.setState({ paymentError: 'Dodo Payments is still confirming your payment. Check again shortly.' });
    } catch (error) {
      if ([400, 404, 409].includes(error.status)) {
        this.pendingPayment = null;
        try { sessionStorage.removeItem(pendingPaymentKey); } catch { /* The invalid receipt was cleared in memory. */ }
        if (this.mounted) await this.loadBilling();
      }
      if (this.mounted) this.setState({ paymentError: error.message });
    } finally {
      this.paying = false;
      if (this.mounted) this.setState({ paymentStatus: '' });
    }
  }

  async allowMic(deviceId = '') {
    if (this.testingMic || this.starting) return;
    this.testingMic = true;
    this.setState({ error: '', micPending: true });
    try {
      const devices = navigator.mediaDevices;
      if (!devices) throw new Error('Open Honu over HTTPS or localhost to use your microphone.');
      const stream = await devices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
      if (!this.mounted) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      clearInterval(this.meterTimer);
      this.micStream?.getTracks().forEach(track => track.stop());
      this.micStream = stream;
      this.micContext = this.micContext || new AudioContext();
      await this.micContext.resume();
      if (!this.mounted) return;
      const analyser = this.micContext.createAnalyser();
      const source = this.micContext.createMediaStreamSource(stream);
      source.connect(analyser);
      this.micSource?.disconnect();
      this.micSource = source;
      const samples = new Float32Array(analyser.fftSize);
      this.meterTimer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const energy = samples.reduce((sum, sample) => sum + sample ** 2, 0) / samples.length;
        this.setState({ level: Math.min(1, Math.sqrt(energy) * 8) });
      }, 100);
      const track = stream.getAudioTracks()[0];
      track.addEventListener('ended', () => {
        if (this.mounted && this.micStream === stream) {
          clearInterval(this.meterTimer);
          this.setState({ mic: false, error: 'Your microphone disconnected. Reconnect it and try again.' });
        }
      });
      const inputs = (await devices.enumerateDevices()).filter(device => device.kind === 'audioinput');
      if (this.mounted) this.setState({ mic: true, devices: inputs, deviceId: track.getSettings().deviceId || deviceId });
    } catch (error) {
      if (this.mounted) this.setState({
        mic: Boolean(this.micStream?.getAudioTracks().some(track => track.readyState === 'live') && this.micSource),
        error: error.name === 'NotAllowedError' ? 'Allow microphone access in your browser and try again.' :
          error.name === 'NotFoundError' ? 'Connect a microphone, then try again.' : error.message,
      });
    } finally {
      this.testingMic = false;
      if (this.mounted) this.setState({ micPending: false });
    }
  }

  async playSound() {
    try {
      const ctx = this.chimeContext ||= new AudioContext();
      await ctx.resume();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      oscillator.frequency.value = 660;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.2, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.33);
      this.setState({ sound: true, error: '' });
    } catch {
      this.setState({ error: 'The test sound could not play. Check your audio output.' });
    }
  }

  async begin(event) {
    event.preventDefault();
    const { billing, mic } = this.state;
    if (!mic || this.testingMic || this.starting || this.paying || !(billing?.freeInterviews || billing?.credits)) return;
    this.starting = true;
    this.setState({ busy: true, error: '' });
    const { len, style, cam, deviceId } = this.state;
    try {
      await loadVoiceSdk();
      if (!this.mounted) return;
      const connection = await api('/interviews', {
        resumeId: this.props.resume.id,
        role: this.state.role.trim(),
        minutes: [15, 30, 45][len],
        style: ['friendly', 'realistic', 'tough'][style],
      });
      if (this.mounted) this.props.start({ ...connection, cam, deviceId });
      else api('/interviews/' + connection.id + '/finish', {}).catch(() => {});
    } catch (error) {
      if (this.mounted) {
        this.setState({ error: error.message });
        if (error.status === 402) this.loadBilling();
      }
    } finally {
      this.starting = false;
      if (this.mounted) this.setState({ busy: false });
    }
  }

  face() {
    const map = ['....LLLLLL....','..LLLLLLLLLL..','.LLLLLLLLLLLL.','.LLLLLLLLLLLL.','LLLDDLLLLDDLLL','LLLDDLLLLDDLLL','LLLLLLLLLLLLLL','LOOLLLLLLLLOOL','LLLLDLLLLDLLLL','LLLLLDDDDLLLLL','.LLLLLLLLLLLL.','.LLLLLLLLLLLL.','..LLLLLLLLLL..','....LLLLLL....'];
    const chars = 't%S;:o'; const out = []; let k = 3;
    map.forEach((row, y) => row.split('').forEach((v, x) => {
      if (v === '.') return; k = (k * 31 + 7) % 97;
      const bg = v === 'L' ? (k % 5 === 0 ? '#F5C400' : '#FFD23F') : v === 'D' ? '#111111' : '#D93A0E';
      out.push({ x: x * 12, y: y * 12, bg, ink: v === 'D' ? '#111111' : 'rgba(14,14,12,0.45)', ch: v === 'D' ? '' : chars[k % chars.length] });
    }));
    return out;
  }
  renderVals() {
    const { mic, cam, sound, len, style, level } = this.state;
    if (!this.avatar) this.avatar = this.face();
    const L = ['15 min', '30 min', '45 min'], Q = [5, 8, 12], Sty = ['Friendly', 'Realistic', 'Tough'];
    const seg = (arr, cur, key) => arr.map((label, i) => ({ label, on: cur === i, bg: cur === i ? '#111111' : '#EDEDE7', ink: cur === i ? '#FFFFFF' : '#111111', pick: () => { if (!this.starting) this.setState({ [key]: i }); } }));
    return {
      avatar: this.avatar,
      micOn: mic, micOff: !mic, ready: mic,
      micBorder: mic ? 'rgba(43,76,255,0.6)' : 'rgba(255,90,54,0.5)',
      micHelp: mic ? 'Connected. Speak normally to test your level.' : 'Honu needs to hear your answers. Your browser will ask for permission.',
      allowMic: () => this.allowMic(),
      level: Array.from({ length: 40 }, (_, i) => ({ h: i < level * 40 ? 70 : 15, bg: i < level * 40 ? '#2B4CFF' : '#CFCFC7' })),
      soundHelp: sound ? 'Played a short chime â€” if you heard it, youâ€™re set.' : 'Play a quick sound to check your volume.',
      soundLabel: sound ? 'Play again' : 'Play test sound',
      playSound: () => this.playSound(),
      camOn: cam, toggleCam: () => this.setState({ cam: !cam }),
      camJustify: cam ? 'flex-end' : 'flex-start', camTrack: cam ? '#111111' : '#CFCFC7',
      lengths: seg(L, len, 'len'), styles: seg(Sty, style, 'style'),
      lengthName: L[len], questionCount: Q[len], styleName: Sty[style].toLowerCase()
    };
  }

  render() {
    const v = this.renderVals();
    const { billing, busy, paymentError, paymentStatus } = this.state;
    const canStart = Boolean(billing?.freeInterviews || billing?.credits);
    return (
      <div style={{ position: 'relative', minHeight: '100vh', overflow: 'hidden', fontFamily: '\'Archivo\', system-ui, sans-serif', color: '#111111', background: 'radial-gradient(ellipse 60% 45% at 80% 10%, rgba(143,124,255,0.16), rgba(143,124,255,0) 70%), radial-gradient(ellipse 50% 40% at 0% 100%, rgba(43,76,255,0.08), rgba(43,76,255,0) 70%), #FAFAF7' }}>
        <div className="setup-dots" aria-hidden="true" style={{ position: 'absolute', inset: '0', opacity: 0.35 }}></div>

        <div style={{ position: 'relative', zIndex: 2, maxWidth: '1180px', margin: '0 auto', padding: '28px 24px 64px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '32px' }}>

          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
            <a href="#/" style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '44px', padding: '0 16px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid #111111', textDecoration: 'none', fontSize: '16px', color: '#111111' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18 9 12l6-6"></path></svg>
              Back
            </a>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '36px', padding: '0 14px', borderRadius: '999px', background: '#7B5CFF', color: '#111111', font: '700 12px \'JetBrains Mono\', monospace', letterSpacing: '0.06em' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>
              VOICE PRACTICE
            </span>
          </header>

          <section style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '720px' }}>
            <span style={{ font: '700 12px \'JetBrains Mono\', monospace', letterSpacing: '0.12em', color: '#7B5CFF' }}>AI INTERVIEW Â· SETUP</span>
            <h1 style={{ margin: '0', fontWeight: 800, fontSize: 'clamp(40px, 5vw, 68px)', letterSpacing: '-0.04em', lineHeight: 1 }}>quick check before we start.</h1>
            <p style={{ margin: '0', fontSize: '18px', lineHeight: 1.5, color: '#55554F' }}>Honu will speak with you out loud and ask questions based on {this.props.resume.name}. Make sure it can hear you.</p>
          </section>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', alignItems: 'flex-start' }}>
            <div style={{ flex: '999 1 560px', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '14px' }}>

              <article style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '22px', borderRadius: '18px', background: '#FFFFFF', border: `1.5px solid ${v.micBorder}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                  <span aria-hidden="true" style={{ width: '44px', height: '44px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#111111', color: '#FFFFFF', flex: 'none' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0"></path><path d="M12 18v3"></path></svg>
                  </span>
                  <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '19px', fontWeight: 500 }}>Microphone <span style={{ font: '700 11px \'JetBrains Mono\', monospace', color: '#D93A0E', marginLeft: '6px' }}>REQUIRED</span></span>
                    <span style={{ fontSize: '15px', color: '#55554F' }}>{v.micHelp}</span>
                  </div>
                  {v.micOff ? (<>
                    <button type="button" disabled={this.state.micPending} onClick={v.allowMic} style={{ height: '44px', padding: '0 18px', borderRadius: '10px', border: '0', background: '#111111', color: '#FFFFFF', font: '500 16px \'Archivo\', sans-serif', cursor: 'pointer' }}>{this.state.micPending ? 'Waiting for microphoneâ€¦' : 'Allow microphone'}</button>
                  </>) : null}
                  {v.micOn ? (<>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px', font: '700 12px \'JetBrains Mono\', monospace', color: '#111111' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>
                      ALLOWED
                    </span>
                  </>) : null}
                </div>
                {v.micOn ? (<>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '14px', borderRadius: '12px', background: '#FFFFFF' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                      <label htmlFor="mic-select" style={{ font: '700 11px \'JetBrains Mono\', monospace', letterSpacing: '0.08em', color: '#55554F' }}>INPUT</label>
                      <select id="mic-select" value={this.state.deviceId} disabled={this.state.busy} onChange={event => this.allowMic(event.target.value)} style={{ height: '36px', padding: '0 10px', borderRadius: '8px', border: '1px solid #111111', background: '#FFFFFF', color: '#111111', font: '400 14px \'Archivo\', sans-serif' }}>
                        {this.state.devices.map((device, i) => (
                          <option key={device.deviceId} value={device.deviceId}>{device.label || 'Microphone ' + (i + 1)}</option>
                        ))}
                      </select>
                    </div>
                    <div role="img" aria-label="Microphone level" style={{ display: 'flex', alignItems: 'flex-end', gap: '3px', height: '40px' }}>
                      {(v.level || []).map((l, i1) => (<React.Fragment key={i1}>
                        <span style={{ flex: 1, height: `${l.h}%`, minHeight: '3px', borderRadius: '2px', background: l.bg, transition: 'height .12s' }}></span>
                      </React.Fragment>))}
                    </div>
                    <span style={{ fontSize: '14px', color: '#55554F' }}>Say â€œhi Honuâ€ â€” the bars should move.</span>
                  </div>
                </>) : null}
              </article>

              <article style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', padding: '22px', borderRadius: '18px', background: '#FFFFFF', border: '2px solid #111111', boxShadow: '4px 4px 0 #111111' }}>
                <span aria-hidden="true" style={{ width: '44px', height: '44px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#EDEDE7', color: '#111111', flex: 'none' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"></path><path d="M15.5 8.5a5 5 0 0 1 0 7"></path><path d="M18.5 5.5a9 9 0 0 1 0 13"></path></svg>
                </span>
                <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '19px', fontWeight: 500 }}>Speakers or headphones</span>
                  <span style={{ fontSize: '15px', color: '#55554F' }}>{v.soundHelp}</span>
                </div>
                <button type="button" onClick={v.playSound} style={{ height: '44px', padding: '0 18px', borderRadius: '10px', border: '1.5px solid #111111', background: 'transparent', color: '#111111', font: '500 16px \'Archivo\', sans-serif', cursor: 'pointer' }}>{v.soundLabel}</button>
              </article>

              <article style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', padding: '22px', borderRadius: '18px', background: '#FFFFFF', border: '2px solid #111111', boxShadow: '4px 4px 0 #111111' }}>
                <span aria-hidden="true" style={{ width: '44px', height: '44px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#EDEDE7', color: '#111111', flex: 'none' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="13" height="12" rx="2"></rect><path d="m16 10 5-3v10l-5-3"></path></svg>
                </span>
                <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '19px', fontWeight: 500 }}>Camera <span style={{ font: '700 11px \'JetBrains Mono\', monospace', color: '#6E6E66', marginLeft: '6px' }}>OPTIONAL</span></span>
                  <span style={{ fontSize: '15px', color: '#55554F' }}>Only you see your video. It helps you practise eye contact.</span>
                </div>
                <button type="button" role="switch" aria-checked={v.camOn} aria-label="Camera" onClick={v.toggleCam} style={{ width: '60px', height: '34px', borderRadius: '999px', border: '0', padding: '3px', display: 'flex', justifyContent: v.camJustify, background: v.camTrack, cursor: 'pointer' }}>
                  <span style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#FFFFFF', border: '2px solid #111111', boxSizing: 'border-box', display: 'block' }}></span>
                </button>
              </article>

              <article style={{ display: 'flex', flexDirection: 'column', gap: '18px', padding: '22px', borderRadius: '18px', background: '#FFFFFF', border: '2px solid #111111', boxShadow: '4px 4px 0 #111111' }}>
                <span style={{ font: '700 12px \'JetBrains Mono\', monospace', letterSpacing: '0.1em', color: '#55554F' }}>INTERVIEW SETTINGS</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label htmlFor="role" style={{ fontSize: '15px', color: '#55554F' }}>Target role (optional)</label>
                  <input id="role" type="text" value={this.state.role} maxLength={100} disabled={busy} placeholder="e.g. Software engineer" onChange={event => this.setState({ role: event.target.value })} style={{ height: '46px', padding: '0 14px', borderRadius: '10px', border: '1px solid #111111', background: '#FFFFFF', color: '#111111', font: '400 16px \'Archivo\', sans-serif' }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '18px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '15px', color: '#55554F' }}>Length</span>
                    <div role="radiogroup" aria-label="Interview length" style={{ display: 'flex', gap: '6px' }}>
                      {(v.lengths || []).map((o, i2) => (<React.Fragment key={i2}>
                        <button type="button" role="radio" aria-checked={o.on} onClick={o.pick} style={{ flex: 1, height: '44px', borderRadius: '10px', border: '0', cursor: 'pointer', font: '500 15px \'Archivo\', sans-serif', background: o.bg, color: o.ink }}>{o.label}</button>
                      </React.Fragment>))}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '15px', color: '#55554F' }}>Interviewer style</span>
                    <div role="radiogroup" aria-label="Interviewer style" style={{ display: 'flex', gap: '6px' }}>
                      {(v.styles || []).map((o, i3) => (<React.Fragment key={i3}>
                        <button type="button" role="radio" aria-checked={o.on} onClick={o.pick} style={{ flex: 1, height: '44px', borderRadius: '10px', border: '0', cursor: 'pointer', font: '500 15px \'Archivo\', sans-serif', background: o.bg, color: o.ink }}>{o.label}</button>
                      </React.Fragment>))}
                    </div>
                  </div>
                </div>
              </article>
            </div>

            <aside style={{ flex: '1 1 340px', display: 'flex', flexDirection: 'column', gap: '18px', padding: '24px', borderRadius: '22px', background: '#FFFFFF', border: '2px solid #111111', boxShadow: '6px 6px 0 #7B5CFF' }}>
              <div style={{ display: 'flex', justifyContent: 'center', padding: '18px 0 6px' }}>
                <div aria-hidden="true" style={{ position: 'relative', width: '168px', height: '168px', filter: 'drop-shadow(5px 5px 0 #111111)' }}>
                  {(v.avatar || []).map((c, i4) => (<React.Fragment key={i4}>
                    <span className="setup-px" style={{ left: `${c.x}px`, top: `${c.y}px`, width: '11px', height: '11px', background: c.bg, color: c.ink }}>{c.ch}</span>
                  </React.Fragment>))}
                </div>
              </div>
              <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '24px', fontWeight: 500, letterSpacing: '-0.02em' }}>Honu</span>
                <span style={{ fontSize: '15px', color: '#55554F' }}>your interviewer Â· {v.styleName}</span>
              </div>
              <ul style={{ margin: '0', padding: '0', listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '15px', lineHeight: 1.45, color: '#3A3A35' }}>
                <li style={{ display: 'flex', gap: '10px' }}><span style={{ font: '700 12px \'JetBrains Mono\', monospace', color: '#7B5CFF', paddingTop: '2px' }}>01</span>About {v.questionCount} questions over {v.lengthName}, drawn from your resume</li>
                <li style={{ display: 'flex', gap: '10px' }}><span style={{ font: '700 12px \'JetBrains Mono\', monospace', color: '#7B5CFF', paddingTop: '2px' }}>02</span>Speak naturally. Your words appear in the live transcript as you answer.</li>
                <li style={{ display: 'flex', gap: '10px' }}><span style={{ font: '700 12px \'JetBrains Mono\', monospace', color: '#7B5CFF', paddingTop: '2px' }}>03</span>Review your transcript and get feedback on your completed answers.</li>
              </ul>

              {billing?.freeInterviews ? (
                <div className="setup-credits" role="status"><strong>Free interviews Â· test mode</strong></div>
              ) : <section className="setup-credits" aria-labelledby="setup-credits-heading">
                <div className="setup-credits__header">
                  <h2 id="setup-credits-heading">Interview credits</h2>
                  {billing && <span>{billing.credits} available</span>}
                </div>
                {billing?.checkoutEnabled && <div className="setup-credits__plans">
                  {billing.plans.map(plan => (
                    <button key={plan.id} type="button" disabled={busy || !!paymentStatus || !!this.pendingPayment}
                      onClick={() => this.buy(plan.id)}>
                      <strong>{rupees.format(plan.amount / 100)}</strong>
                      <span>{plan.credits} {plan.credits === 1 ? 'interview' : 'interviews'}</span>
                    </button>
                  ))}
                </div>}
                {billing?.checkoutEnabled && <p>Use this browser to access your credits. One credit is used when your first answer is saved.</p>}
                {billing?.checkoutEnabled === false && <p>Checkout is currently unavailable.</p>}
                {!billing && !paymentError && <p role="status">Checking your creditsâ€¦</p>}
                {paymentStatus && <p role="status">{paymentStatus}</p>}
                {paymentError && <p role="alert" className="honu-error">{paymentError}</p>}
                {paymentError && !paymentStatus && (this.pendingPayment || !billing) && (
                  <button type="button" className="setup-credits__retry" onClick={() => {
                    if (this.pendingPayment) this.buy();
                    else { this.setState({ paymentError: '' }); this.loadBilling(); }
                  }}>{this.pendingPayment ? 'Check payment again' : 'Retry credit check'}</button>
                )}
              </section>}
              {this.state.error && <p className="honu-error" role="alert">{this.state.error}</p>}
              <button type="button" className="honu-inline-button setup-start" disabled={busy || this.state.micPending || !v.ready || !canStart || !!paymentStatus}
                onClick={event => this.begin(event)}>
                {busy ? 'Preparing your interviewâ€¦' : !billing ? 'Checking interview accessâ€¦' : !canStart ? 'An interview credit is required' :
                  !v.ready ? 'Allow your microphone to start' : 'Start interview'}
              </button>
              <span style={{ textAlign: 'center', fontSize: '13px', color: '#55554F' }}>LiveKit carries the call. Deepgram transcribes your microphone, and Honu uses your answers to generate feedback.</span>
            </aside>
          </div>
        </div>
      </div>
    );
  }
}

export default InterviewSetupScreen;



