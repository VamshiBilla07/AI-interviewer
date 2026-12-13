// RoastScreen — converted from the Honu design canvas (Roast.dc.html).
// Inline styles mirror the design exactly; see DESIGN.md for the tokens they use.
import React from 'react';
import './RoastScreen.css';

class RoastScreen extends React.Component {
  constructor(p) { super(p); this.state = { spice: 1, copyStatus: '' }; this.clusters = this.build(); }
  build() {
    const defs = [
      { left: '-1%', top: '6%', cols: 8, rows: 7, seed: 7, fill: [['#FF4A1C','#2A0A00'],['#D93A0E','#2A0A00']] },
      { left: '88%', top: '30%', cols: 10, rows: 12, seed: 31, scatter: 0.45, fill: [['#FFD23F','#3A2A00'],['#F5C400','#3A2A00']] },
      { left: '-2%', top: '78%', cols: 12, rows: 9, seed: 19, fill: [['#E4E4DE','#55554F'],['#CFCFC7','#55554F']] }
    ];
    const chars = ['t','%','S','t',';',':','o','X'];
    return defs.map((d) => {
      let s = d.seed * 9973; const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
      const cells = [];
      for (let y = 0; y < d.rows; y++) for (let x = 0; x < d.cols; x++) {
        const dx = (x - d.cols / 2 + 0.5) / (d.cols / 2), dy = (y - d.rows / 2 + 0.5) / (d.rows / 2);
        const dist = dx * dx + dy * dy + (r() - 0.5) * 0.45, ch = chars[Math.floor(r() * chars.length)];
        if (dist < 0.78 && (!d.scatter || r() < d.scatter)) { const f = d.fill[Math.floor(r() * d.fill.length)]; cells.push({ x: x * 16, y: y * 16, bg: f[0], ink: f[1], ch }); }
        else if (dist < 1.2 && r() < 0.35) cells.push({ x: x * 16, y: y * 16, bg: 'transparent', ink: 'rgba(17,17,17,0.25)', ch });
      }
      return { left: d.left, top: d.top, w: d.cols * 16, h: d.rows * 16, cells };
    });
  }
  async copyRoast() {
    const { verdict, burns } = this.renderVals();
    const text = [verdict, ...burns.map(item => item.burn + '\n' + item.fix)].join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      this.setState({ copyStatus: 'Copied feedback to your clipboard.' });
    } catch {
      this.setState({ copyStatus: 'Clipboard access is unavailable. Select the feedback to copy it.' });
    }
  }

  renderVals() {
    const sp = this.state.spice;
    const { score: burnN, verdicts, burns } = this.props.result;
    return {
      clusters: this.clusters,
      levels: ['Mild', 'Spicy', 'Scorched'].map((label, i) => ({ label, on: sp === i, bg: sp === i ? '#FF4A1C' : '#EDEDE7', ink: sp === i ? '#111111' : '#111111', pick: () => this.setState({ spice: i, copyStatus: '' }) })),
      meter: Array.from({ length: 10 }, (_, i) => ({ bg: i < burnN ? (burnN >= 7 ? '#111111' : burnN >= 5 ? '#2B4CFF' : '#FF4A1C') : 'rgba(14,14,12,0.15)' })),
      burnText: burnN + '/10',
      burnLabel: 'Resume score ' + burnN + ' out of 10',
      verdict: verdicts[sp],
      burns: burns.map((b) => ({ section: b.section, quote: b.quote, burn: b.burns[sp], fix: b.fix, heat: 'BURN ' + (sp + 1) + '/3' }))
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div style={{ position: 'relative', minHeight: '100vh', overflow: 'hidden', fontFamily: '\'Archivo\', system-ui, sans-serif', color: '#111111', background: 'radial-gradient(ellipse 70% 45% at 50% 0%, rgba(43,76,255,0.10), rgba(43,76,255,0) 70%), radial-gradient(ellipse 50% 40% at 100% 100%, rgba(255,90,54,0.10), rgba(255,90,54,0) 70%), #FAFAF7' }}>
        <div className="roast-dots" aria-hidden="true" style={{ position: 'absolute', inset: '0', opacity: 0.35 }}></div>

        {(v.clusters || []).map((cl, i1) => (<React.Fragment key={i1}>
          <div aria-hidden="true" style={{ position: 'absolute', left: cl.left, top: cl.top, width: `${cl.w}px`, height: `${cl.h}px`, filter: 'drop-shadow(5px 5px 0 #111111)' }}>
            {(cl.cells || []).map((c, i2) => (<React.Fragment key={i2}>
              <span className="roast-cell" style={{ left: `${c.x}px`, top: `${c.y}px`, background: c.bg, color: c.ink }}>{c.ch}</span>
            </React.Fragment>))}
          </div>
        </React.Fragment>))}

        <div style={{ position: 'relative', zIndex: 2, maxWidth: '1120px', margin: '0 auto', padding: '28px 24px 72px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '32px' }}>

          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
            <a href="#/" style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '44px', padding: '0 16px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid #111111', textDecoration: 'none', fontSize: '16px', color: '#111111' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18 9 12l6-6"></path></svg>
              New upload
            </a>
            <span style={{ display: 'flex', alignItems: 'center', gap: '10px', height: '44px', padding: '0 14px', borderRadius: '12px', background: '#FFFFFF', font: '500 13px \'JetBrains Mono\', monospace', color: '#55554F' }}>
              <span style={{ width: '22px', height: '26px', borderRadius: '4px', background: '#FF4A1C', color: '#fff', fontSize: '7px', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: '3px', boxSizing: 'border-box' }}>{this.props.resume.extension.toUpperCase()}</span>
              {this.props.resume.name}
            </span>
          </header>

          <section style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '28px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: '1 1 480px' }}>
              <span style={{ font: '700 12px \'JetBrains Mono\', monospace', letterSpacing: '0.12em', color: '#D93A0E' }}>ROAST MY RESUME</span>
              <h1 style={{ margin: '0', fontWeight: 800, fontSize: 'clamp(40px, 5vw, 68px)', letterSpacing: '-0.045em', lineHeight: 1 }}>the roast is served.</h1>
              <p style={{ margin: '0', fontSize: '18px', lineHeight: 1.5, color: '#55554F', maxWidth: '560px' }}>Honest, a little mean, and entirely about the page — not you. Every burn comes with a fix.</p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '18px 20px', borderRadius: '18px', background: '#FFFFFF', border: '2px solid #111111', boxShadow: '4px 4px 0 #111111' }}>
              <span style={{ font: '700 12px \'JetBrains Mono\', monospace', letterSpacing: '0.1em', color: '#55554F' }}>SPICE LEVEL</span>
              <div role="radiogroup" aria-label="Spice level" style={{ display: 'flex', gap: '6px' }}>
                {(v.levels || []).map((lv, i3) => (<React.Fragment key={i3}>
                  <button type="button" role="radio" aria-checked={lv.on} onClick={lv.pick} style={{ height: '44px', padding: '0 16px', borderRadius: '10px', border: '0', cursor: 'pointer', font: '500 16px \'Archivo\', sans-serif', background: lv.bg, color: lv.ink }}>{lv.label}</button>
                </React.Fragment>))}
              </div>
            </div>
          </section>

          <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: '16px' }}>
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '24px', alignItems: 'center', flexWrap: 'wrap', padding: '28px', borderRadius: '22px', background: '#FFD23F', color: '#111111', border: '2px solid #111111', boxShadow: '4px 4px 0 #111111' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 'none' }}>
                <span style={{ font: '700 12px \'JetBrains Mono\', monospace', letterSpacing: '0.1em', color: '#6B5200' }}>RESUME SCORE</span>
                <div aria-label={v.burnLabel} role="img" style={{ display: 'flex', gap: '4px' }}>
                  {(v.meter || []).map((m, i4) => (<React.Fragment key={i4}>
                    <span style={{ width: '18px', height: '30px', borderRadius: '3px', background: m.bg }}></span>
                  </React.Fragment>))}
                </div>
                <span style={{ font: '700 22px \'JetBrains Mono\', monospace', color: '#111111' }}>{v.burnText}</span>
              </div>
              <p style={{ margin: '0', flex: '1 1 380px', fontSize: 'clamp(22px, 2.4vw, 30px)', fontWeight: 300, lineHeight: 1.3, letterSpacing: '-0.02em' }}>{v.verdict}</p>
            </div>

            {(v.burns || []).map((b, i5) => (<React.Fragment key={i5}>
              <article style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '22px', borderRadius: '18px', background: '#FFFFFF', border: '2px solid #111111', boxShadow: '4px 4px 0 #111111' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ font: '700 12px \'JetBrains Mono\', monospace', letterSpacing: '0.08em', color: '#111111' }}>{b.section}</span>
                  <span style={{ font: '700 12px \'JetBrains Mono\', monospace', color: '#D93A0E' }}>{b.heat}</span>
                </div>
                <blockquote style={{ margin: '0', padding: '12px 14px', borderRadius: '10px', background: '#FFFFFF', font: '500 14px/1.5 \'JetBrains Mono\', monospace', color: '#55554F' }}>“{b.quote}”</blockquote>
                <p style={{ margin: '0', fontSize: '19px', lineHeight: 1.4, fontWeight: 500, letterSpacing: '-0.01em' }}>{b.burn}</p>
                <p style={{ margin: '0', display: 'flex', gap: '8px', fontSize: '15px', lineHeight: 1.45, color: '#55554F' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111111" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none', marginTop: '3px' }}><path d="M20 6 9 17l-5-5"></path></svg>
                  <span><strong style={{ fontWeight: 600, color: '#111111' }}>Fix:</strong> {b.fix}</span>
                </p>
              </article>
            </React.Fragment>))}
          </section>

          <section style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '20px', flexWrap: 'wrap', padding: '26px 28px', borderRadius: '22px', background: '#FFFFFF', border: '2px solid #111111', boxShadow: '4px 4px 0 #111111' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <h2 style={{ margin: '0', fontSize: '28px', fontWeight: 700, letterSpacing: '-0.03em' }}>Ready to rewrite?</h2>
              <p style={{ margin: '0', fontSize: '16px', color: '#55554F' }}>Review suggested edits alongside your resume.</p>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button type="button" style={{ height: '48px', padding: '0 20px', borderRadius: '12px', border: '1.5px solid #111111', background: 'transparent', font: '500 16px \'Archivo\', sans-serif', color: '#111111', cursor: 'pointer' }} onClick={() => this.copyRoast()}>Copy feedback</button>
              <a href="#/improve" style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '48px', padding: '0 22px', borderRadius: '12px', background: '#111111', color: '#FFFFFF', textDecoration: 'none', fontSize: '16px', fontWeight: 500 }}>
                Improve my resume
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"></path><path d="m13 6 6 6-6 6"></path></svg>
              </a>
            </div>
            {this.state.copyStatus && <p role="status">{this.state.copyStatus}</p>}
          </section>
        </div>
      </div>
    );
  }
}

export default RoastScreen;
