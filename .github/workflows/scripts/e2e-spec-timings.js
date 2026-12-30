#!/usr/bin/env node

/**
 * Refreshes `e2e-spec-timings.json`, the seconds each spec takes, which `e2e-plan.js` balances the shards with.
 *
 * Usage: e2e-spec-timings.js <owner/repo> <run id>... (needs `gh`)
 *        e2e-spec-timings.js --logs <job name>=<log file>...
 *
 * It reads the logs of the e2e jobs of those Tests runs and writes the median of each spec. Give it a few recent runs: a
 * spec that none of them ran is dropped, and stale numbers only make the shards uneven.
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { readSpecs } = require('./e2e-plan');

const TIMINGS_FILE = path.join(__dirname, 'e2e-spec-timings.json');
const E2E_JOB = /^e2e-(?:test|shard) \((\w+), /;
const LOG_FETCHES = 8;

const run = promisify(execFile);
const seconds = (line) => Date.parse(line.slice(0, 24).replace(/(\.\d{3})\d*Z?.*/, '$1Z')) / 1000;

const specFinder = (specs) => (shown, siblings) => {
  const ends = (name) => specs.filter((spec) => spec.endsWith(`/${ name }`));
  const candidates = ends(shown);

  if (candidates.length < 2) {
    return candidates[0];
  }

  const roots = candidates.map((spec) => spec.slice(0, -shown.length));

  return candidates.find((_, i) => siblings.every((sibling) => specs.includes(`${ roots[i] }${ sibling }`)));
};

const parseSpecSeconds = (log, specs) => {
  const starts = [];
  let end;

  // eslint-disable-next-line no-control-regex
  log.replace(/^\uFEFF/, '').replace(/\x1b\[[0-9;]*m/g, '').split('\n').forEach((line) => {
    const running = line.match(/ {2}Running: +(\S+\.spec\.ts) +\((\d+) of \d+\)/);

    if (running) {
      if (running[2] === '1') {
        starts.length = 0;
        end = undefined;
      }
      starts.push({ shown: running[1], at: seconds(line) });
    } else if (line.includes('(Run Finished)')) {
      end = seconds(line);
    }
  });

  if (!end) {
    return {};
  }

  const find = specFinder(specs);
  const shown = starts.map((s) => s.shown);

  return Object.fromEntries(starts
    .map((s, i) => [find(s.shown, shown), (starts[i + 1]?.at ?? end) - s.at])
    .filter(([spec]) => spec));
};

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const collect = (logs, specs) => {
  const samples = {};

  logs.forEach(({ job, log }) => {
    const username = job.match(E2E_JOB)?.[1];

    Object.entries(username ? parseSpecSeconds(log, specs) : {}).forEach(([spec, value]) => {
      samples[username] = samples[username] || {};
      samples[username][spec] = [...(samples[username][spec] || []), value];
    });
  });

  return Object.fromEntries(Object.keys(samples).sort().map((username) => [
    username,
    Object.fromEntries(Object.keys(samples[username]).sort().map((spec) => [spec, Math.round(median(samples[username][spec]))])),
  ]));
};

const fetchLogs = async(repo, runIds) => {
  const jobs = [];
  const logs = [];

  for (const runId of runIds) {
    const { stdout } = await run('gh', [
      'api', '--paginate', `repos/${ repo }/actions/runs/${ runId }/jobs?filter=all&per_page=100`,
      '--jq', '.jobs[] | select(.conclusion == "success") | [.id, .name] | @tsv'
    ]);

    jobs.push(...stdout.trim().split('\n').map((line) => line.split('\t')).filter(([, name]) => E2E_JOB.test(name)));
  }

  const next = async() => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { stdout } = await run('gh', ['api', '--allow-escape-sequences', `repos/${ repo }/actions/jobs/${ job[0] }/logs`], { maxBuffer: 64 * 1024 * 1024 });

      logs.push({ job: job[1], log: stdout });
    }
  };

  await Promise.all(Array.from({ length: LOG_FETCHES }, next));

  return logs;
};

const main = async(args) => {
  const logs = args[0] === '--logs' ? args.slice(1).map((arg) => {
    const at = arg.lastIndexOf('=');

    return { job: arg.slice(0, at), log: fs.readFileSync(arg.slice(at + 1), 'utf8') };
  }) : await fetchLogs(args[0], args.slice(1));

  const root = path.resolve(__dirname, '..', '..', '..');
  const timings = collect(logs, readSpecs(root).map((s) => s.spec));

  fs.writeFileSync(TIMINGS_FILE, `${ JSON.stringify(timings, null, 2) }\n`);
  Object.entries(timings).forEach(([username, specs]) => {
    const values = Object.values(specs);

    console.log(`${ username }: ${ values.length } specs, ${ values.reduce((sum, v) => sum + v, 0) }s`);
  });
};

module.exports = { collect, parseSpecSeconds };

if (require.main === module) {
  if (process.argv.length < 4) {
    console.error('Usage: e2e-spec-timings.js <owner/repo> <run id>...');
    process.exit(1);
  }

  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
