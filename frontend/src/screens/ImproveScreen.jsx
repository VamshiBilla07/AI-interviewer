import React from 'react';
import { downloadResumePdf } from '../api';
import ResumePreview from './ResumePreview.jsx';
import { defaultResumeTemplate, resumeTemplates } from '../../../shared/resume-templates.mjs';
import './ImproveScreen.css';

const sections = [
  ['Summary', /^(summary|profile|objective|professional summary)\b/i],
  ['Experience', /^(experience|work experience|employment|professional experience|internships?)\b/i],
  ['Projects', /^(projects?|personal projects|selected projects)\b/i],
  ['Skills', /^(skills|technical skills|tech stack|technologies)\b/i],
  ['Education', /^(education|academic background|coursework)\b/i],
  ['Certifications', /^(certifications?|licenses|credentials)\b/i],
  ['Formatting', /^formatting\b/i],
];

function sectionLabel(value) {
  const heading = typeof value === 'string' ? value.trim() : '';
  return sections.find(([, pattern]) => pattern.test(heading))?.[0] ?? 'Other';
}

export default class ImproveScreen extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      filter: 'All', choice: {}, draft: null, previewTarget: null,
      previewMode: 'revised', template: defaultResumeTemplate, mobileView: 'review', downloadBusy: false, downloadError: '',
    };
    this.workspace = React.createRef();
    this.storageKey = 'honu-edits-' + props.resume.id;
    try {
      const saved = JSON.parse(sessionStorage.getItem(this.storageKey));
      if (saved && Object.hasOwn(resumeTemplates, saved.template)) {
        this.state.template = saved.template;
        this.state.choice = Object.fromEntries(Object.entries(saved.choice || {}).filter(([i, value]) =>
          props.result.suggestions[i] && ['accepted', 'skipped'].includes(value)));
      }
    } catch { /* Review works when tab storage is unavailable. */ }
  }

  componentDidUpdate(_props, previous) {
    const { choice, template } = this.state;
    if (previous.choice === choice && previous.template === template) return;
    try { sessionStorage.setItem(this.storageKey, JSON.stringify({ choice, template })); } catch { /* Keep in memory. */ }
  }

  acceptedIndexes() {
    return this.props.result.suggestions.flatMap((_, index) =>
      this.state.choice[index] === 'accepted' ? [index] : []);
  }

  decide(index, decision) {
    this.setState(({ choice }) => {
      const next = choice[index] === decision ? undefined : decision;
      return {
        choice: { ...choice, [index]: next },
        draft: null,
        ...(next === 'accepted' ? { previewMode: 'revised', previewTarget: { index } } : {}),
      };
    });
  }

  showRewrite(index) {
    const mobile = window.matchMedia('(max-width: 860px)').matches;
    this.setState(({ choice }) => ({
      draft: choice[index] === 'accepted' ? null : index,
      previewMode: 'revised',
      previewTarget: { index },
      ...(mobile ? { mobileView: 'preview' } : {}),
    }), () => {
      if (mobile) this.workspace.current?.scrollIntoView({ block: 'start' });
    });
  }

  async download() {
    if (this.state.downloadBusy) return;
    const { id, name } = this.props.resume;
    const { template } = this.state;
    const accepted = this.acceptedIndexes();
    this.setState({ downloadBusy: true, downloadError: '' });
    try {
      const pdf = await downloadResumePdf(id, accepted, template);
      const url = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = name.replace(/\.[^.]+$/, '') + '-revised-' + template + '.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      this.setState({ downloadError: error.message });
    } finally {
      this.setState({ downloadBusy: false });
    }
  }

  render() {
    const { resume, result } = this.props;
    const { filter, choice, draft, previewTarget, previewMode, template, mobileView, downloadBusy, downloadError } = this.state;
    const accepted = this.acceptedIndexes();
    const suggestions = result.suggestions.map((item, index) => ({
      ...item, index, section: sectionLabel(item.section),
    }));
    const counts = new Map([['All', suggestions.length]]);
    for (const { section } of suggestions) counts.set(section, (counts.get(section) ?? 0) + 1);
    const reviewed = suggestions.filter(({ index }) => choice[index]).length;
    const acceptedLabel = accepted.length + (accepted.length === 1 ? ' accepted rewrite' : ' accepted rewrites');

    return (
      <main className="improve-workspace">
        <div className="improve-shell">
          <header className="improve-top">
            <a className="improve-button" href="#/">New upload</a>
            <div className="improve-file" title={resume.name}>
              <span aria-hidden="true">{resume.extension.toUpperCase()}</span>
              <bdi>{resume.name}</bdi>
            </div>
            <button className="improve-button improve-button--primary" type="button"
              disabled={downloadBusy} onClick={() => this.download()}>
              {downloadBusy ? 'Preparing PDF…' : 'Download PDF'}
            </button>
          </header>
          {downloadError && <p className="honu-error improve-download-error" role="alert">{downloadError}</p>}

          <div className="improve-intro">
            <h1>Improve your resume</h1>
            <p>Review each rewrite in context, then download the version you want.</p>
          </div>

          <div ref={this.workspace}>
            <div className="improve-mobile-views" role="group" aria-label="Workspace view">
              <button type="button" aria-pressed={mobileView === 'review'} onClick={() => this.setState({ mobileView: 'review' })}>Review</button>
              <button type="button" aria-pressed={mobileView === 'preview'} onClick={() => this.setState({ mobileView: 'preview' })}>Resume preview</button>
            </div>

            <div className="improve-review" data-mobile-view={mobileView}>
              <section className="improve-editor" aria-labelledby="improve-suggestions-heading">
                <header className="improve-editor__header">
                  <h2 id="improve-suggestions-heading">Suggested rewrites</h2>
                  <div role="status">{reviewed} of {suggestions.length} reviewed · {acceptedLabel}</div>
                  {suggestions.length > 0 && <div className="improve-progress" aria-hidden="true">
                    <div style={{ width: reviewed / suggestions.length * 100 + '%' }} />
                  </div>}
                </header>
                {counts.size > 1 && <div className="improve-filters" role="group" aria-label="Filter suggestions">
                  {Array.from(counts, ([label, count]) => (
                    <button className="improve-filter" key={label} type="button" aria-pressed={filter === label}
                      onClick={() => this.setState({ filter: label })}>
                      {label}<span>{count}</span>
                    </button>
                  ))}
                </div>}

                <div className="improve-suggestions">
                  {suggestions.length === 0 && <p>No specific rewrites were suggested for this resume.</p>}
                  {suggestions.filter(item => filter === 'All' || item.section === filter).map(item => {
                    const status = choice[item.index];
                    const active = previewMode === 'revised' && draft === item.index;
                    return (
                      <article key={item.index} className="improve-suggestion" data-accepted={status === 'accepted'}>
                        <header>
                          <h3>{item.section}</h3>
                          {status && <span>{status === 'accepted' ? 'Accepted' : 'Skipped'}</span>}
                        </header>
                        <div className="improve-comparison">
                          <div><strong>Before</strong><p>{item.before}</p></div>
                          <div><strong>Suggested</strong><p>{item.after}</p></div>
                        </div>
                        <p className="improve-why">{item.why}</p>
                        <div className="improve-suggestion__actions">
                          <button type="button" className="improve-button" aria-controls="resume-preview"
                            onClick={() => this.showRewrite(item.index)}>
                            {active || status === 'accepted' ? 'Show in preview' : 'Preview edit'}
                          </button>
                          <div>
                            <button type="button" className="improve-button"
                              onClick={() => this.decide(item.index, 'skipped')}>
                              {status === 'skipped' ? 'Undo skip' : 'Skip'}
                            </button>
                            <button type="button" className={'improve-button' + (status === 'accepted' ? '' : ' improve-button--primary')}
                              onClick={() => this.decide(item.index, 'accepted')}>
                              {status === 'accepted' ? 'Undo accept' : 'Accept'}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              <ResumePreview text={result.text} suggestions={result.suggestions} accepted={accepted} draft={draft}
                mode={previewMode} target={previewTarget}
                templateId={template} onTemplate={value => this.setState({ template: value })}
                acceptDraft={index => this.decide(index, 'accepted')}
                clearDraft={() => this.setState({ draft: null, previewTarget: null })}
                onMode={mode => this.setState({ previewMode: mode, draft: null, previewTarget: null })} />
            </div>
          </div>
        </div>
      </main>
    );
  }
}
