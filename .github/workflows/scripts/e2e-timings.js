#!/usr/bin/env node


const { execFileSync } = require('child_process');
const { parseRetries } = require('./e2e-retries');

const MODES = [
  {
    job: 'e2e-test', name: 'full', description: 'against Rancher', color: '#8b95a7', colorName: 'gray'
  },
  {
    job: 'e2e-test-integration', name: 'integration', description: 'replayed, no Rancher', color: '#2f6fde', colorName: 'blue'
  },
  {
    job: 'e2e-test-generate', name: 'generate', description: 'against Rancher, recording', color: '#e8a33d', colorName: 'amber'
  },
];
const TEST_STEP = 'Run user tests';
// Cypress jobs that are not charted, whose retries are still reported
const OTHER_CYPRESS_JOBS = ['a11y-test'];
const LOG_FETCHES = 8;
// Above this many rows the retries table is collapsed
const RETRIES_SHOWN = 15;
const CHARTED = ['full', 'integration'];
const NO_BAR = -1;

const [repo, runId, attempt = '1'] = process.argv.slice(2);

if (!repo || !runId) {
  console.error('Usage: e2e-timings.js <owner/repo> <run id> <run attempt>');
  process.exit(1);
}

const minutes = (start, end) => (start && end ? (new Date(end) - new Date(start)) / 60000 : undefined);
const fmt = (n) => (n === undefined ? '-' : n.toFixed(1));
const sum = (list) => list.reduce((total, n) => total + (n || 0), 0);
const max = (list) => list.reduce((m, n) => Math.max(m, n || 0), 0);

const output = execFileSync('gh', [
  'api', '--paginate', `repos/${ repo }/actions/runs/${ runId }/attempts/${ attempt }/jobs?per_page=100`,
  '--jq', '.jobs[] | {id, name, conclusion, started_at, completed_at, steps: [.steps[] | {name, started_at, completed_at}]}'
], { encoding: 'utf8' });

const jobs = output.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
const runStarted = execFileSync('gh', ['api', `repos/${ repo }/actions/runs/${ runId }/attempts/${ attempt }`, '--jq', '.run_started_at'], { encoding: 'utf8' }).trim();

const timings = {};
const finished = {};
const groups = [];
const jobMode = (job) => {
  const match = job.steps.some((s) => s.name === TEST_STEP) && job.name.match(/^([\w-]+) \(([^,]+), [^,]+, (.+?)(?:, \d+\/\d+)?\)$/);

  return { match, mode: match && MODES.find((m) => m.job === match[1]) };
};

// Not gh api, which refuses to print a response with terminal escape sequences, and every job log has them
const readLog = async(job, token) => {
  const response = await fetch(`${ process.env.GITHUB_API_URL || 'https://api.github.com' }/repos/${ repo }/actions/jobs/${ job.id }/logs`, { headers: { Authorization: `Bearer ${ token }` } });

  if (!response.ok) {
    throw new Error(`HTTP ${ response.status } ${ response.statusText }`);
  }

  return response.text();
};

const retriesSection = async() => {
  const cypressJobs = jobs.filter((job) => job.completed_at && (jobMode(job).mode || OTHER_CYPRESS_JOBS.includes(job.name)));
  const results = [];
  const queue = [...cypressJobs];
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();
  const fetchLogs = async() => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        results.push({ job, ...parseRetries(await readLog(job, token)) });
      } catch (e) {
        console.error(`Could not read the log of ${ job.name }: ${ e.message }`);
        results.push({ job, error: true });
      }
    }
  };

  await Promise.all(Array.from({ length: LOG_FETCHES }, fetchLogs));
  results.sort((a, b) => a.job.name.localeCompare(b.job.name, undefined, { numeric: true }));

  const retried = results.flatMap((r) => (r.tests || []).map((test) => ({ job: r.job, ...test })));
  const flaky = retried.filter((t) => t.passed);
  const stalls = results.filter((r) => r.stalls);
  const unread = results.filter((r) => r.error);
  const out = ['### Tests that needed a retry', ''];
  const facts = [];

  if (retried.length) {
    const jobCount = new Set(retried.map((t) => t.job.id)).size;

    facts.push(`${ retried.length } tests needed a retry in ${ jobCount } of ${ results.length } Cypress jobs: ${ flaky.length } passed on a retry (flaky) and ${ retried.length - flaky.length } failed every attempt.`);
  } else {
    facts.push(`No test needed a retry in the ${ results.length } Cypress ${ results.length === 1 ? 'job' : 'jobs' }.`);
  }
  if (stalls.length) {
    facts.push(`Cypress stalled and was restarted in ${ stalls.map((r) => `${ r.job.name } (${ r.stalls }x)`).join(', ') }.`);
  }
  if (unread.length) {
    facts.push(`The logs of ${ unread.map((r) => r.job.name).join(', ') } could not be read.`);
  }
  out.push(facts.join(' '));

  if (retried.length) {
    const table = [
      '| Job | Spec | Test | Failed attempts | Result |',
      '| --- | --- | --- | --- | --- |',
      ...retried.map((t) => `| ${ t.job.name } | ${ t.spec.replace(/^cypress\/e2e\/tests\//, '') } | ${ t.title.replace(/\|/g, '\\|') } | ${ t.failed.join(', ') } of ${ t.attempts } | ${ t.passed ? 'passed on a retry' : '❌ failed' } |`),
    ];

    out.push('');
    if (retried.length > RETRIES_SHOWN) {
      out.push('<details><summary>Every test that needed a retry</summary>', '', ...table, '', '</details>');
    } else {
      out.push(...table);
    }
  }

  return out.join('\n');
};

jobs.forEach((job) => {
  const { match, mode } = jobMode(job);

  if (!mode || !job.completed_at) {
    return;
  }

  const group = `${ match[2] }: ${ match[3].replace(/@/g, '') }`;
  const step = job.steps.find((s) => s.name === TEST_STEP);

  if (!groups.includes(group)) {
    groups.push(group);
  }

  const jobMinutes = minutes(job.started_at, job.completed_at);
  const testMinutes = minutes(step?.started_at, step?.completed_at);
  const shards = timings[mode.name]?.[group];

  timings[mode.name] = timings[mode.name] || {};
  timings[mode.name][group] = {
    wall:       Math.max(shards?.wall || 0, jobMinutes),
    ci:         (shards?.ci || 0) + jobMinutes,
    tests:      shards?.tests === undefined && testMinutes === undefined ? undefined : (shards?.tests || 0) + (testMinutes || 0),
    shards:     (shards?.shards || 0) + 1,
    conclusion: shards && shards.conclusion !== 'success' ? shards.conclusion : job.conclusion,
  };
  finished[mode.name] = [finished[mode.name], job.completed_at].filter(Boolean).sort().pop();
});

groups.sort();

const series = (mode, field) => groups.map((g) => timings[mode.name][g]?.[field]);
const modes = MODES.filter((m) => timings[m.name]).sort((a, b) => sum(series(b, 'ci')) - sum(series(a, 'ci')));

if (!modes.length) {
  retriesSection().then((retries) => console.log(['No e2e jobs have finished in this run.', '', retries].join('\n')));

  return;
}

const charted = MODES.filter((m) => CHARTED.includes(m.name) && timings[m.name]);

const chart = (title, field) => {
  const rows = groups.flatMap((g) => charted.map((m) => ({
    label: `${ g } (${ m.name })`,
    mode:  m,
    value: timings[m.name][g]?.[field],
  })));
  const top = Math.ceil(max(rows.map((r) => r.value)) / 5) * 5 || 5;

  return [
    '```mermaid',
    '---',
    'config:',
    '  xyChart:',
    '    width: 900',
    `    height: ${ 80 + rows.length * 24 }`,
    '  themeVariables:',
    '    xyChart:',
    `      plotColorPalette: "${ charted.map((m) => m.color).join(', ') }"`,
    '---',
    'xychart-beta horizontal',
    `  title "${ title }"`,
    `  x-axis [${ rows.map((r) => `"${ r.label }"`).join(', ') }]`,
    `  y-axis "Minutes" 0 --> ${ top }`,
    ...charted.map((m) => `  bar [${ rows.map((r) => r.mode === m && r.value !== undefined ? fmt(r.value) : NO_BAR).join(', ') }]`),
    '```',
  ].join('\n');
};

const totals = modes.map((m) => ({
  mode:     m,
  done:     minutes(runStarted, finished[m.name]),
  jobSum:   sum(series(m, 'ci')),
  jobMax:   max(series(m, 'wall')),
  testsSum: sum(series(m, 'tests')),
  passed:   groups.filter((g) => timings[m.name][g]?.conclusion === 'success').length,
  ran:      groups.filter((g) => timings[m.name][g]).length,
}));

const lines = [];
const legend = charted.map((m) => `${ m.name } is ${ m.colorName }`).join(', ');

lines.push('## E2E timings by mode');
lines.push('');
lines.push(`Run [${ runId }](https://github.com/${ repo }/actions/runs/${ runId }) (attempt ${ attempt }). One bar per feature group: ${ legend }. A group run in shards shows its slowest shard.`);
lines.push('');
lines.push('| Mode | Groups passed | Finished after (from run start) | Slowest job | All jobs (CI minutes) | Running the tests only |');
lines.push('| --- | --- | --- | --- | --- | --- |');
totals.forEach((t) => {
  lines.push(`| **${ t.mode.name }** (${ t.mode.description }) | ${ t.passed } / ${ t.ran } | ${ fmt(t.done) } min | ${ fmt(t.jobMax) } min | ${ fmt(t.jobSum) } min | ${ fmt(t.testsSum) } min |`);
});
lines.push('');

const retriesAt = lines.length;

lines.push(chart('Whole job, minutes', 'wall'));
lines.push('');
lines.push('<details><summary>Every job</summary>');
lines.push('');
lines.push(chart(`${ TEST_STEP } step only, minutes (all shards)`, 'tests'));
lines.push('');
lines.push(`| Job | ${ modes.map((m) => `${ m.name } job | ${ m.name } tests`).join(' | ') } |`);
lines.push(`| --- | ${ modes.map(() => '--- | ---').join(' | ') } |`);
groups.forEach((g) => {
  const cells = modes.map((m) => {
    const t = timings[m.name][g];
    const icon = !t ? '' : (t.conclusion === 'success' ? ' ✅' : ' ❌');

    const shards = t?.shards > 1 ? ` (${ t.shards } shards)` : '';

    return `${ fmt(t?.wall) }${ icon }${ shards } | ${ fmt(t?.tests) }`;
  });

  lines.push(`| ${ g } | ${ cells.join(' | ') } |`);
});
lines.push('');
lines.push('</details>');

retriesSection().then((retries) => {
  lines.splice(retriesAt, 0, retries, '');
  console.log(lines.join('\n'));
});
