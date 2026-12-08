import React, { useEffect, useMemo, useRef, useState } from 'react';
import './PrepStudioScreen.css';

const STORAGE_KEY = 'honu-prep-studio-v1';

const TRACKS = [
  { id: 'any', label: 'Any role' },
  { id: 'swe', label: 'Software engineering' },
  { id: 'ml', label: 'Machine learning' },
];

const TOOLS = [
  {
    id: 'star-method',
    category: 'Behavioral',
    title: 'The STAR method',
    url: 'https://nationalcareers.service.gov.uk/careers-advice/interview-advice/the-star-method',
    description: 'Structure behavioral stories around Situation, Task, Action, and Result without rambling.',
    tracks: ['any', 'swe', 'ml'],
  },
  {
    id: 'grind-75',
    category: 'Coding',
    title: 'Grind 75',
    url: 'https://www.techinterviewhandbook.org/grind75/',
    description: 'Customize a focused coding study plan by weekly hours, topic balance, and difficulty.',
    tracks: ['swe'],
  },
  {
    id: 'ml-interviews-book',
    category: 'ML fundamentals',
    title: 'Machine Learning Interviews',
    url: 'https://huyenchip.com/ml-interviews-book/',
    description: 'Review core ML concepts, math, and open-ended applied questions from Chip Huyen’s guide.',
    tracks: ['ml'],
  },
  {
    id: 'ncs-interview-guide',
    category: 'Interview planning',
    title: 'National Careers Service interview guide',
    url: 'https://nationalcareers.service.gov.uk/careers-advice/interview-advice',
    description: 'Prepare concise introductions, common non-technical answers, and thoughtful questions to ask.',
    tracks: ['any', 'swe', 'ml'],
  },
  {
    id: 'leetcode-75',
    category: 'Coding',
    title: 'LeetCode 75',
    url: 'https://leetcode.com/studyplan/leetcode-75/',
    description: 'Practice essential patterns like sliding windows, two pointers, trees, graphs, and DP.',
    tracks: ['swe', 'ml'],
  },
  {
    id: 'deep-ml',
    category: 'ML coding',
    title: 'Deep-ML',
    url: 'https://www.deep-ml.com/',
    description: 'Implement matrix ops, loss functions, softmax, and neural layers from scratch in Python.',
    tracks: ['ml'],
  },
  {
    id: 'neetcode-roadmap',
    category: 'Coding',
    title: 'NeetCode Roadmap',
    url: 'https://neetcode.io/roadmap',
    description: 'Follow a visual dependency tree of algorithm topics so you build prerequisites in order.',
    tracks: ['swe'],
  },
  {
    id: 'system-design-primer',
    category: 'System design',
    title: 'System Design Primer',
    url: 'https://github.com/donnemartin/system-design-primer',
    description: 'Review caching, queues, sharding, consistency tradeoffs, and classic architecture walkthroughs.',
    tracks: ['swe'],
  },
  {
    id: 'hello-interview',
    category: 'System design',
    title: 'Hello Interview',
    url: 'https://www.hellointerview.com/learn/system-design/in-a-hurry/introduction',
    description: 'Walk through a repeatable system design framework from requirements to deep dives.',
    tracks: ['swe'],
  },
  {
    id: 'greatfrontend',
    category: 'Frontend',
    title: 'GreatFrontEnd',
    url: 'https://www.greatfrontend.com/questions',
    description: 'Practice UI components, async state, race conditions, and accessibility under interview constraints.',
    tracks: ['swe'],
  },
  {
    id: 'sqlbolt',
    category: 'SQL',
    title: 'SQLBolt',
    url: 'https://sqlbolt.com/',
    description: 'Refresh joins, aggregations, filtering, and subqueries with quick interactive exercises.',
    tracks: ['swe', 'ml'],
  },
  {
    id: 'datalemur',
    category: 'SQL',
    title: 'DataLemur',
    url: 'https://datalemur.com/questions',
    description: 'Solve realistic product and analytics SQL interview questions with window functions and dates.',
    tracks: ['swe', 'ml'],
  },
  {
    id: 'google-ml-crash-course',
    category: 'ML fundamentals',
    title: 'Google ML Crash Course',
    url: 'https://developers.google.com/machine-learning/crash-course',
    description: 'Sharpen intuition on precision-recall tradeoffs, thresholds, regularization, and generalization.',
    tracks: ['ml'],
  },
  {
    id: 'seeing-theory',
    category: 'Statistics',
    title: 'Seeing Theory',
    url: 'https://seeing-theory.brown.edu/',
    description: 'Build visual intuition for probability, distributions, confidence intervals, and hypothesis tests.',
    tracks: ['ml'],
  },
  {
    id: 'pytorch-basics',
    category: 'ML coding',
    title: 'PyTorch Basics',
    url: 'https://docs.pytorch.org/tutorials/beginner/basics/intro.html',
    description: 'Brush up on tensors, datasets, autograd, and clean training loops before live ML coding.',
    tracks: ['ml'],
  },
  {
    id: 'ml-systems-design',
    category: 'ML system design',
    title: 'Machine Learning Systems Design',
    url: 'https://github.com/chiphuyen/machine-learning-systems-design',
    description: 'Practice framing objectives, baselines, feature pipelines, evaluation, and monitoring.',
    tracks: ['ml'],
  },
  {
    id: 'made-with-ml',
    category: 'ML system design',
    title: 'Made With ML',
    url: 'https://madewithml.com/',
    description: 'Review end-to-end MLOps, reproducibility, testing, and production deployment patterns.',
    tracks: ['ml'],
  },
  {
    id: 'aced-peer-practice',
    category: 'Mock interviews',
    title: 'Aced peer practice',
    url: 'https://aced.io/practice',
    description: 'Pair with another candidate for live timed mock interviews and mutual feedback.',
    tracks: ['swe', 'ml'],
  },
];

const ROUNDS_BY_TRACK = {
  any: [
    {
      id: 'any-intro',
      title: 'Introduce yourself',
      minutes: 2,
      prompt: 'You have two minutes with the hiring manager. What experience led you here, and why does this role make sense as your next step?',
      checks: [
        'Name a responsibility in this role that interests you.',
        'Connect it to one concrete example from your experience.',
        'Finish with what you hope to contribute.',
      ],
      nextToolId: 'ncs-interview-guide',
    },
    {
      id: 'any-setback',
      title: 'Tell a setback story',
      minutes: 4,
      prompt: 'Tell me about a time a plan fell apart. What was your responsibility, what did you change, and what happened afterward?',
      checks: [
        'Set the scene briefly and explain what was at stake.',
        'Identify one decision you personally made.',
        'Give an observable result and a lesson you applied later.',
      ],
      nextToolId: 'star-method',
    },
    {
      id: 'any-priorities',
      title: 'Handle competing priorities',
      minutes: 4,
      prompt: 'Two people need your help before the same deadline. Describe a time you faced that choice and how you communicated your decision.',
      checks: [
        'Explain how you compared urgency and impact.',
        'Describe what you told each person.',
        'Say how you knew the decision worked or what you would change.',
      ],
      nextToolId: 'star-method',
    },
    {
      id: 'any-questions',
      title: 'Ask the interviewer',
      minutes: 3,
      prompt: 'You have three minutes at the end of the interview. What two questions would help you decide whether to take this job?',
      checks: [
        'Tie one question to the team’s actual work.',
        'Ask for a concrete example of success in the first few months.',
        'Prepare a follow-up you could ask based on the answer.',
      ],
      nextToolId: 'ncs-interview-guide',
    },
  ],
  swe: [
    {
      id: 'swe-unique-stretch',
      title: 'Find a unique stretch',
      minutes: 15,
      prompt: 'Given a sequence of event names, return the length of the longest contiguous stretch with no repeated name. For [a, b, a, c, b], the answer is 3. Talk through your algorithm and write pseudocode.',
      checks: [
        'Define what stays true about your current window.',
        'When a name repeats, keep the left boundary from moving backward.',
        'Trace an empty list and adjacent duplicates. Justify the time and space bounds.',
      ],
      nextToolId: 'leetcode-75',
    },
    {
      id: 'swe-reminders',
      title: 'Design scheduled reminders',
      minutes: 25,
      prompt: 'Design a service that sends reminders at a chosen time. Some users schedule them months ahead. How would your design handle a burst of reminders and a worker restarting mid-send?',
      checks: [
        'Clarify scale, accuracy of delivery time, and acceptable duplicates.',
        'Walk a reminder from the write API through durable storage to delivery.',
        'Explain retries, idempotency, and how you would measure late delivery.',
      ],
      nextToolId: 'system-design-primer',
    },
    {
      id: 'swe-returning-customers',
      title: 'Count returning customers',
      minutes: 10,
      prompt: 'A table orders(order_id, customer_id, placed_at) has one row per completed order. Sketch a SQL query that counts customers who ordered on at least two distinct UTC calendar dates.',
      checks: [
        'Group by customer and convert timestamps to UTC dates.',
        'Use a distinct date count so two purchases on one day count once.',
        'Count the qualifying groups and test a pair of orders around midnight.',
      ],
      nextToolId: 'datalemur',
    },
    {
      id: 'swe-search-box',
      title: 'Build a search box',
      minutes: 15,
      prompt: 'Outline an autocomplete component backed by a remote API. What happens when a slow response for the first letter arrives after a response for the whole word?',
      checks: [
        'Explain how you handle stale results and unnecessary requests.',
        'Describe loading, empty, and error states.',
        'Walk through selecting a suggestion with a keyboard and a screen reader.',
      ],
      nextToolId: 'greatfrontend',
    },
  ],
  ml: [
    {
      id: 'ml-threshold',
      title: 'Choose a decision threshold',
      minutes: 8,
      prompt: 'Only 1% of transactions are fraudulent. A reviewer can investigate 100 flags per day. How would you evaluate a model and choose which transactions to send for review?',
      checks: [
        'Compare against a baseline and account for missed fraud and false alarms.',
        'Explain what precision and recall at the review budget tell you.',
        'Choose a time-based holdout and explain how delayed labels affect evaluation.',
      ],
      nextToolId: 'google-ml-crash-course',
    },
    {
      id: 'ml-softmax',
      title: 'Implement stable softmax',
      minutes: 12,
      prompt: 'Write pseudocode that turns each row of a matrix of logits into probabilities. How do you handle a row containing logits of 1000 and 1001?',
      checks: [
        'Subtract the row maximum before exponentiation.',
        'Normalize each row independently and explain why the shift preserves probabilities.',
        'Test equal logits and verify each row sums to one within tolerance.',
      ],
      nextToolId: 'deep-ml',
    },
    {
      id: 'ml-recommender',
      title: 'Design a recommender',
      minutes: 25,
      prompt: 'A learning platform wants to recommend the next lesson. Design the first version and explain how you would decide whether learners benefit.',
      checks: [
        'Define success for learners and a simple popularity baseline.',
        'Describe candidate selection, ranking, cold starts, and leakage risks.',
        'Pair offline metrics with an online experiment and a guardrail.',
      ],
      nextToolId: 'ml-systems-design',
    },
    {
      id: 'ml-experiment',
      title: 'Interpret an experiment',
      minutes: 10,
      prompt: 'A team reports that a new onboarding screen increased completion from 40% to 42%. What would you check before recommending a rollout?',
      checks: [
        'Ask for sample sizes, randomization unit, and exposure period.',
        'Distinguish a two percentage point lift from a five percent relative lift.',
        'Discuss uncertainty, practical impact, and any harmed cohorts.',
      ],
      nextToolId: 'seeing-theory',
    },
  ],
};

function loadState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
      checks: parsed.checks && typeof parsed.checks === 'object' ? parsed.checks : {},
      savedIds: Array.isArray(parsed.savedIds) ? parsed.savedIds : [],
    };
  } catch {
    return { notes: {}, checks: {}, savedIds: [] };
  }
}

function formatClock(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function PrepStudioScreen() {
  const libraryRef = useRef(null);
  const [persisted, setPersisted] = useState(loadState);
  const [track, setTrack] = useState('any');
  const [roundId, setRoundId] = useState(ROUNDS_BY_TRACK.any[0].id);
  const [reviewOpen, setReviewOpen] = useState(false);

  const rounds = ROUNDS_BY_TRACK[track];
  const activeRound = rounds.find(item => item.id === roundId) || rounds[0];
  const fullSeconds = activeRound.minutes * 60;

  const [secondsLeft, setSecondsLeft] = useState(fullSeconds);
  const [running, setRunning] = useState(false);

  const [query, setQuery] = useState('');
  const [toolTrack, setToolTrack] = useState('all');
  const [savedOnly, setSavedOnly] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts.
    }
  }, [persisted]);

  useEffect(() => {
    setRunning(false);
    setSecondsLeft(activeRound.minutes * 60);
  }, [activeRound.id, activeRound.minutes]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft(prev => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  function selectTrack(nextTrack) {
    setTrack(nextTrack);
    setRoundId(ROUNDS_BY_TRACK[nextTrack][0].id);
  }

  function updateNotes(value) {
    setPersisted(prev => ({
      ...prev,
      notes: { ...prev.notes, [activeRound.id]: value },
    }));
  }

  function toggleCheck(index) {
    setPersisted(prev => {
      const current = Array.isArray(prev.checks[activeRound.id])
        ? [...prev.checks[activeRound.id]]
        : [false, false, false];
      current[index] = !current[index];
      return {
        ...prev,
        checks: { ...prev.checks, [activeRound.id]: current },
      };
    });
  }

  function toggleSaveTool(id) {
    setPersisted(prev => {
      const exists = prev.savedIds.includes(id);
      return {
        ...prev,
        savedIds: exists ? prev.savedIds.filter(item => item !== id) : [...prev.savedIds, id],
      };
    });
  }

  const roundChecks = Array.isArray(persisted.checks[activeRound.id])
    ? persisted.checks[activeRound.id]
    : [false, false, false];
  const checkedCount = roundChecks.filter(Boolean).length;
  const nextTool = TOOLS.find(tool => tool.id === activeRound.nextToolId);

  const filteredTools = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return TOOLS.filter(tool => {
      if (savedOnly && !persisted.savedIds.includes(tool.id)) return false;
      if (toolTrack !== 'all' && !tool.tracks.includes(toolTrack)) return false;
      if (!needle) return true;
      return (
        tool.title.toLowerCase().includes(needle) ||
        tool.category.toLowerCase().includes(needle) ||
        tool.description.toLowerCase().includes(needle)
      );
    });
  }, [query, toolTrack, savedOnly, persisted.savedIds]);

  const savedSet = useMemo(() => new Set(persisted.savedIds), [persisted.savedIds]);
  const hasTimerStarted = running || secondsLeft < fullSeconds;

  function resetToolFilters() {
    setQuery('');
    setToolTrack('all');
    setSavedOnly(false);
  }

  return (
    <div className="prep-page">
      <main className="prep-studio">
        <nav className="prep-nav">
          <a href="#/" className="prep-home-link">← Honu home</a>
        </nav>

        <header className="prep-hero">
          <h1>interview prep studio.</h1>
          <p>Rehearse a round, review your answer, or find a tool for the skill you want to practice.</p>
          <button
            type="button"
            className="prep-jump-btn"
            onClick={() => libraryRef.current?.scrollIntoView({ behavior: 'smooth' })}
          >
            Browse tool library ↓
          </button>
        </header>

        <section aria-label="Practice room">
          <div className="prep-workbench">
            <aside className="prep-picker">
              <h2>Practice room</h2>
              <div>
                <label htmlFor="prep-track-select" className="prep-field-label">Your track</label>
                <select
                  id="prep-track-select"
                  className="prep-select"
                  value={track}
                  onChange={event => selectTrack(event.target.value)}
                >
                  {TRACKS.map(item => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </div>

              <div className="prep-rounds" role="group" aria-label="Practice rounds">
                {rounds.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    className="prep-round-btn"
                    aria-pressed={item.id === activeRound.id}
                    onClick={() => setRoundId(item.id)}
                  >
                    <span>{item.title}</span>
                    <span className="prep-round-mins">{item.minutes} min</span>
                  </button>
                ))}
              </div>
            </aside>

            <div className="prep-workspace">
              <h3>{activeRound.title}</h3>
              <p className="prep-prompt">{activeRound.prompt}</p>

              <div className="prep-timer-row">
                <span
                  className="prep-timer-readout"
                  role="timer"
                  aria-label="Practice time remaining"
                  data-done={secondsLeft === 0}
                >
                  {formatClock(secondsLeft)}
                </span>
                {!hasTimerStarted ? (
                  <button type="button" className="prep-btn" onClick={() => setRunning(true)}>
                    Start timer
                  </button>
                ) : (
                  <>
                    <button type="button" className="prep-btn" onClick={() => setRunning(value => !value)}>
                      {running ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      className="prep-btn"
                      onClick={() => {
                        setRunning(false);
                        setSecondsLeft(fullSeconds);
                      }}
                    >
                      Reset
                    </button>
                  </>
                )}
              </div>

              <div className="prep-notes-wrap">
                <label htmlFor="prep-working-notes" className="prep-field-label">Your working notes</label>
                <textarea
                  id="prep-working-notes"
                  className="prep-notes"
                  placeholder="Outline your answer, sketch pseudocode, or jot down what you want to say."
                  value={persisted.notes[activeRound.id] || ''}
                  onChange={event => updateNotes(event.target.value)}
                />
                <p className="prep-notes-hint">Notes and review checks are saved in this browser.</p>
              </div>

              <div className="prep-review-section">
                <button
                  type="button"
                  className="prep-review-toggle"
                  aria-expanded={reviewOpen}
                  onClick={() => setReviewOpen(value => !value)}
                >
                  <span>{reviewOpen ? '▼' : '▶'} Review your answer</span>
                  <span className="prep-review-count">{checkedCount}/3</span>
                </button>

                {reviewOpen && (
                  <>
                    <ul className="prep-checklist">
                      {activeRound.checks.map((item, index) => (
                        <li key={item} className="prep-check-item">
                          <label>
                            <input
                              type="checkbox"
                              checked={Boolean(roundChecks[index])}
                              onChange={() => toggleCheck(index)}
                            />
                            <span>{item}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    {nextTool && (
                      <p className="prep-next-link">
                        Practice next with{' '}
                        <a href={nextTool.url} target="_blank" rel="noreferrer">{nextTool.title}</a>.
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        <section id="tool-library" ref={libraryRef} className="prep-library" aria-label="Tool library">
          <h2>Tool library</h2>
          <p className="prep-library-sub">Pick a tool for your next session, or save it to build a shortlist.</p>

          <div className="prep-toolbar">
            <div className="prep-search-wrap">
              <label htmlFor="prep-tool-search" className="prep-field-label">Find a tool</label>
              <input
                id="prep-tool-search"
                type="search"
                className="prep-search-input"
                placeholder="Search SQL, coding, behavioral…"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />
            </div>

            <div className="prep-track-filter-wrap">
              <label htmlFor="prep-tool-track" className="prep-field-label">Filter by track</label>
              <select
                id="prep-tool-track"
                className="prep-select"
                value={toolTrack}
                onChange={event => setToolTrack(event.target.value)}
              >
                <option value="all">All tracks</option>
                {TRACKS.map(item => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="prep-saved-filter-btn"
              aria-pressed={savedOnly}
              onClick={() => setSavedOnly(value => !value)}
            >
              Saved ( {persisted.savedIds.length} )
            </button>
          </div>

          <p className="prep-results-count">
            {filteredTools.length} {filteredTools.length === 1 ? 'tool' : 'tools'}
          </p>

          {filteredTools.length > 0 ? (
            <div className="prep-tools-grid">
              {filteredTools.map(tool => {
                const isSaved = savedSet.has(tool.id);
                return (
                  <article key={tool.id} className="prep-tool-card">
                    <span className="prep-tool-cat">{tool.category}</span>
                    <h3>
                      <a href={tool.url} target="_blank" rel="noreferrer">{tool.title} ↗</a>
                    </h3>
                    <p className="prep-tool-desc">{tool.description}</p>
                    <button
                      type="button"
                      className="prep-save-btn"
                      aria-pressed={isSaved}
                      onClick={() => toggleSaveTool(tool.id)}
                    >
                      {isSaved ? '✓ Saved' : '+ Save'}
                    </button>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="prep-empty">
              <p>
                {savedOnly && persisted.savedIds.length === 0
                  ? 'Save tools from the library to see them here.'
                  : 'No tools match these filters.'}
              </p>
              <button type="button" className="prep-btn" onClick={resetToolFilters}>
                Show all tools
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
