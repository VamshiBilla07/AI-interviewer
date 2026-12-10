// LandingScreen — converted from the Honu design canvas (Main.dc.html).
// Inline styles mirror the design exactly; see DESIGN.md for the tokens they use.
import React from 'react';
import { uploadResume } from '../api';
import './LandingScreen.css';

class LandingScreen extends React.Component {
  constructor(p) { super(p); this.state = { drag: false, file: null, error: '', busy: false, mode: null, history: false }; this.clusters = this.buildClusters(); }

  buildClusters() {
    const defs = [
      { left: '2%', top: '12%', cols: 13, rows: 11, seed: 7, fill: [['#FF4A1C','#2A0A00'],['#E03A10','#2A0A00'],['#D93A0E','#2A0A00']] },
      { left: '68%', top: '7%', cols: 28, rows: 22, seed: 31, scatter: 0.42, fill: [['#FFD23F','#3A2A00'],['#FFE27A','#3A2A00'],['#F5C400','#3A2A00']] },
      { left: '0.6%', top: '62%', cols: 3, rows: 12, seed: 11, fill: [['#7B5CFF','#111111'],['#5B3CE6','#111111'],['#111111','#CFCFC7']] },
      { left: '34%', top: '74%', cols: 6, rows: 8, seed: 5, fill: [['#FFFFFF','#111111'],['#FFE27A','#3A2A00']] },
      { left: '46%', top: '82%', cols: 24, rows: 13, seed: 19, fill: [['#E4E4DE','#55554F'],['#DADAD3','#55554F'],['#CFCFC7','#55554F']] },
      { left: '3%', top: '85%', cols: 10, rows: 8, seed: 23, fill: [['rgba(17,17,17,0.08)','rgba(17,17,17,0.45)']] },
      { left: '85%', top: '86%', cols: 9, rows: 9, seed: 41, fill: [['rgba(17,17,17,0.08)','rgba(17,17,17,0.45)']] },
      { left: '14%', top: '81%', cols: 4, rows: 5, seed: 3, scatter: 0.5, fill: [['rgba(17,17,17,0.08)','rgba(17,17,17,0.45)']] }
    ];
    const chars = ['t','t','%','S','t','S','%',';',':','t','o','X'];
    const accents = [['#e57fb0','#4a0f2e'],['#8f6bd6','#111111']];
    return defs.map((d) => {
      let s = d.seed * 9973;
      const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
      const cells = [];
      for (let y = 0; y < d.rows; y++) for (let x = 0; x < d.cols; x++) {
        const dx = (x - d.cols / 2 + 0.5) / (d.cols / 2), dy = (y - d.rows / 2 + 0.5) / (d.rows / 2);
        const dist = dx * dx + dy * dy + (r() - 0.5) * 0.45;
        const ch = chars[Math.floor(r() * chars.length)];
        if (dist < 0.78 && (!d.scatter || r() < d.scatter)) {
          const f = r() < 0.04 ? accents[Math.floor(r() * 2)] : d.fill[Math.floor(r() * d.fill.length)];
          cells.push({ x: x * 16, y: y * 16, bg: f[0], ink: f[1], ch });
        } else if (dist < 1.2 && r() < 0.35) {
          cells.push({ x: x * 16, y: y * 16, bg: 'transparent', ink: 'rgba(17,17,17,0.25)', ch });
        }
      }
      return { left: d.left, top: d.top, w: d.cols * 16, h: d.rows * 16, cells };
    });
  }

  take(file) {
    if (!file || this.uploading) return;
    const ok = /\.(pdf|docx?)$/i.test(file.name);
    if (!ok) return this.setState({ error: 'That file type isn’t supported. Please upload a PDF, DOC or DOCX.', drag: false });
    if (!file.size) return this.setState({ error: 'That file is empty.', drag: false });
    if (file.size > 5 * 1024 * 1024) return this.setState({ error: 'That file is over 5 MB. Please upload a smaller version.', drag: false });
    this.setState({ file, error: '', drag: false });
  }

  async submit(event) {
    event.preventDefault();
    const { file, mode } = this.state;
    if (!file || !mode || this.uploading) return;
    this.uploading = true;
    this.setState({ busy: true, error: '' });
    try {
      this.props.openResume(await uploadResume(file), mode);
    } catch (error) {
      this.setState({ error: error.message });
    } finally {
      this.uploading = false;
      this.setState({ busy: false });
    }
  }

  renderVals() {
    const { drag, file, error, busy, mode } = this.state;
    const go = Boolean(file && mode && !busy);
    const labels = { roast: 'roast', improve: 'polish', interview: 'interview' };
    const opt = (id) => ({
      on: mode === id,
      border: mode === id ? '#2B4CFF' : '#111111',
      bg: mode === id ? '#FFFFFF' : 'rgba(17,17,17,0.04)',
      pick: () => { if (!this.uploading) this.setState({ mode: id }); }
    });
    const r = opt('roast'), im = opt('improve'), iv = opt('interview');
    const kb = file ? (file.size < 1048576 ? Math.max(1, Math.round(file.size / 1024)) + ' KB' : (file.size / 1048576).toFixed(1) + ' MB') : '';
    return {
      clusters: this.clusters,
      empty: !file,
      hasFile: !!file,
      noFile: !file,
      hasError: !!error,
      error,
      dzTitle: drag ? 'Release to upload' : 'Drag & drop your resume',
      dzBorder: drag ? '#2B4CFF' : '#111111',
      dzBg: drag ? '#EDEDE7' : 'rgba(17,17,17,0.03)',
      fileName: file ? file.name : '',
      fileExt: file ? file.name.split('.').pop().toUpperCase() : '',
      fileMeta: kb + (busy ? ' · uploading' : ' · ready'),
      status: !file ? 'PDF · DOC · DOCX · max 5 MB' : busy ? 'uploading and reading your resume…' : mode ? 'ready to ' + labels[mode] : 'pick one to continue',
      cantGo: !go,
      goRoast: !!file && mode === 'roast',
      goImprove: !!file && mode === 'improve',
      goInterview: !!file && mode === 'interview',
      goOther: !file || !mode,
      roastOn: r.on, roastBorder: r.border, roastBg: r.bg, pickRoast: r.pick,
      improveOn: im.on, improveBorder: im.border, improveBg: im.bg, pickImprove: im.pick,
      interviewOn: iv.on, interviewBorder: iv.border, interviewBg: iv.bg, pickInterview: iv.pick,
      btnBg: go ? '#111111' : '#EDEDE7',
      btnInk: go ? '#FFFFFF' : 'rgba(17,17,17,0.35)',
      onDragOver: (e) => { e.preventDefault(); if (!this.state.drag) this.setState({ drag: true }); },
      onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) this.setState({ drag: false }); },
      onDrop: (e) => { e.preventDefault(); this.take(e.dataTransfer && e.dataTransfer.files[0]); },
      onPick: (e) => { this.take(e.target.files[0]); e.target.value = ''; },
      clear: (e) => { e.preventDefault(); e.stopPropagation(); if (!this.uploading) this.setState({ file: null, error: '', mode: null }); },
      submit: event => this.submit(event), busy
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div style={{ position: 'relative', minHeight: '100vh', overflow: 'hidden', fontFamily: '\'Archivo\', system-ui, sans-serif', color: '#111111', background: 'radial-gradient(ellipse 70% 45% at 50% 0%, rgba(43,76,255,0.10), rgba(43,76,255,0) 70%), radial-gradient(ellipse 50% 40% at 100% 100%, rgba(255,90,54,0.10), rgba(255,90,54,0) 70%), #FAFAF7' }}>

        <div className="landing-dots" aria-hidden="true" style={{ position: 'absolute', inset: '0', opacity: 0.35 }}></div>

        {(v.clusters || []).map((cl, i1) => (<React.Fragment key={i1}>
          <div className="landing-cluster" aria-hidden="true" style={{ position: 'absolute', left: cl.left, top: cl.top, width: `${cl.w}px`, height: `${cl.h}px`, filter: 'drop-shadow(6px 6px 0 #111111)' }}>
            {(cl.cells || []).map((c, i2) => (<React.Fragment key={i2}>
              <span className="landing-cell" style={{ left: `${c.x}px`, top: `${c.y}px`, background: c.bg, color: c.ink }}>{c.ch}</span>
            </React.Fragment>))}
          </div>
        </React.Fragment>))}

        <div style={{ position: 'relative', zIndex: 3, padding: '32px 20px 0', display: 'grid', justifyItems: 'center' }}>
          <button type="button" aria-expanded={this.state.history} onClick={() => this.setState(state => ({ history: !state.history }))} style={{ display: 'flex', alignItems: 'center', gap: '10px', height: '48px', padding: '0 20px', borderRadius: '12px', border: '2px solid #111111', background: '#FFFFFF', font: '400 19px \'Archivo\', sans-serif', color: '#111111', cursor: 'pointer', boxShadow: '4px 4px 0 #111111' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l3 2"></path></svg>
            History
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>
          </button>
          {this.state.history && <div className="honu-history">
            {this.props.recent ? <>
              <strong>{this.props.recent.name}</strong>
              <div className="honu-actions">
                <a href="#/roast">Roast</a><a href="#/improve">Improve</a><a href="#/setup">Interview</a>
              </div>
            </> : <p>Your latest upload from this tab will appear here.</p>}
            {this.props.report?.id && <p><a href="#/feedback">Review last interview · {this.props.report.name}</a></p>}
          </div>}
        </div>

        <main style={{ position: 'relative', zIndex: 2, minHeight: 'calc(100vh - 80px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '36px', padding: '32px 20px 48px', boxSizing: 'border-box' }}>
          <div className="landing-intro">
          <h1 className="landing-headline" style={{ margin: '0', fontWeight: 800, fontSize: 'clamp(40px, 5.4vw, 78px)', letterSpacing: '-0.045em', lineHeight: 1, textAlign: 'center', color: '#111111' }}>what’s your story?</h1>
          <p>Upload your resume for writing feedback, suggested edits, or a voice practice interview.</p>
          <div className="landing-cta-row">
            <a href="#/prep" className="landing-prep-cta">Open interview prep studio →</a>
            <a href="/honu.apk" download="honu.apk" className="landing-apk-cta">Download Android App (.apk) ↓</a>
          </div>
          </div>

          <div className="landing-upload" style={{ width: '100%', maxWidth: '660px', boxSizing: 'border-box', padding: '14px', borderRadius: '22px', border: '2px solid #111111', background: '#FFFFFF', boxShadow: '4px 4px 0 #111111' }}>

            <label htmlFor="resume-input" className="landing-dz" data-dragging={this.state.drag} onDragOver={v.onDragOver} onDragEnter={v.onDragOver} onDragLeave={v.onDragLeave} onDrop={v.onDrop} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '10px', minHeight: '176px', padding: '26px 20px', boxSizing: 'border-box', borderRadius: '14px', border: `1.5px dashed ${v.dzBorder}`, background: v.dzBg, cursor: 'pointer', textAlign: 'center', transition: 'background .15s, border-color .15s' }}>
              <input id="resume-input" className="landing-sr" type="file" accept=".pdf,.doc,.docx" onChange={v.onPick} />

              {v.empty ? (<>
                <span className="landing-upload-icon" aria-hidden="true" style={{ width: '52px', height: '52px', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FFFFFF', color: '#111111', boxShadow: '4px 4px 0 #111111' }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V4"></path><path d="m7 9 5-5 5 5"></path><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"></path></svg>
                </span>
                <span style={{ fontSize: '22px', fontWeight: 500, letterSpacing: '-0.02em', color: '#111111' }}>{v.dzTitle}</span>
                <span style={{ fontSize: '16px', color: '#55554F' }}>or <span style={{ textDecoration: 'underline', textUnderlineOffset: '3px', color: '#111111', fontWeight: 500 }}>browse your files</span></span>
              </>) : null}

              {v.hasFile ? (<>
                <span className="landing-file-enter" style={{ display: 'flex', alignItems: 'center', gap: '14px', width: '100%', maxWidth: '460px', padding: '14px 16px', boxSizing: 'border-box', borderRadius: '12px', background: '#FFFFFF', boxShadow: '4px 4px 0 #111111', textAlign: 'left' }}>
                  <span aria-hidden="true" style={{ flex: 'none', width: '42px', height: '48px', borderRadius: '8px', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: '7px', boxSizing: 'border-box', background: '#FF4A1C', color: '#111111', font: '700 10px \'JetBrains Mono\', monospace' }}>{v.fileExt}</span>
                  <span style={{ flex: 1, minWidth: '0', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <span style={{ fontSize: '17px', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.fileName}</span>
                    <span style={{ font: '500 12px \'JetBrains Mono\', monospace', color: '#55554F' }}>{v.fileMeta}</span>
                  </span>
                  <button type="button" aria-label="Remove file" onClick={v.clear} style={{ flex: 'none', width: '44px', height: '44px', border: '0', borderRadius: '10px', background: '#EDEDE7', color: '#111111', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
                  </button>
                </span>
                <span style={{ fontSize: '14px', color: '#55554F' }}>Drop another file to replace it</span>
              </>) : null}
            </label>

            {v.hasError ? (<>
              <p role="alert" style={{ margin: '10px 6px 0', fontSize: '15px', color: '#D93A0E' }}>{v.error}</p>
            </>) : null}

            {v.hasFile ? (<>
              <div className="landing-options" role="group" aria-label="What should we do with your resume?" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))', gap: '10px', marginTop: '12px' }}>
                <button type="button" aria-pressed={v.roastOn} onClick={v.pickRoast} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '8px', padding: '14px', minHeight: '112px', boxSizing: 'border-box', borderRadius: '14px', border: `2px solid ${v.roastBorder}`, background: v.roastBg, textAlign: 'left', cursor: 'pointer', fontFamily: '\'Archivo\', sans-serif', color: '#111111', transition: 'background .15s, border-color .15s' }}>
                  <span aria-hidden="true" style={{ width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FF4A1C', color: '#111111' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1.2-3.6 2.4-4.6.3 1.6 1.1 2.6 2.1 2.6 0-3 .5-5.5.5-8Z"></path></svg>
                  </span>
                  <span style={{ fontSize: '18px', fontWeight: 500, letterSpacing: '-0.01em' }}>Roast my resume</span>
                  <span style={{ fontSize: '14px', lineHeight: 1.35, color: '#55554F' }}>Brutally honest feedback, no sugar-coating.</span>
                </button>
                <button type="button" aria-pressed={v.improveOn} onClick={v.pickImprove} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '8px', padding: '14px', minHeight: '112px', boxSizing: 'border-box', borderRadius: '14px', border: `2px solid ${v.improveBorder}`, background: v.improveBg, textAlign: 'left', cursor: 'pointer', fontFamily: '\'Archivo\', sans-serif', color: '#111111', transition: 'background .15s, border-color .15s' }}>
                  <span aria-hidden="true" style={{ width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FFD23F', color: '#111111' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v4"></path><path d="M12 17v4"></path><path d="M3 12h4"></path><path d="M17 12h4"></path><path d="m6 6 2.5 2.5"></path><path d="m15.5 15.5 2.5 2.5"></path><path d="m18 6-2.5 2.5"></path><path d="M8.5 15.5 6 18"></path></svg>
                  </span>
                  <span style={{ fontSize: '18px', fontWeight: 500, letterSpacing: '-0.01em' }}>Improve my resume</span>
                  <span style={{ fontSize: '14px', lineHeight: 1.35, color: '#55554F' }}>Sharper bullets, better structure, ready to send.</span>
                </button>
                <button type="button" aria-pressed={v.interviewOn} onClick={v.pickInterview} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '8px', padding: '14px', minHeight: '112px', boxSizing: 'border-box', borderRadius: '14px', border: `2px solid ${v.interviewBorder}`, background: v.interviewBg, textAlign: 'left', cursor: 'pointer', fontFamily: '\'Archivo\', sans-serif', color: '#111111', transition: 'background .15s, border-color .15s' }}>
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' }}>
                    <span aria-hidden="true" style={{ width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#7B5CFF', color: '#111111' }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0"></path><path d="M12 18v3"></path></svg>
                    </span>
                  </span>
                  <span style={{ fontSize: '18px', fontWeight: 500, letterSpacing: '-0.01em' }}>AI interview</span>
                  <span style={{ fontSize: '14px', lineHeight: 1.35, color: '#55554F' }}>Practice a mock interview based on your resume.</span>
                </button>
              </div>
            </>) : null}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', padding: '14px 6px 2px 8px' }}>
              <span style={{ font: '500 13px \'JetBrains Mono\', monospace', color: '#55554F' }}>{v.status}</span>
              <button type="button" className="landing-submit" onClick={v.submit} disabled={v.cantGo}>
                {v.busy ? 'Reading file…' : v.goRoast ? 'Roast my resume' : v.goImprove ? 'Review rewrites' :
                  v.goInterview ? 'Set up interview' : 'Continue'}
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }
}

export default LandingScreen;
