#!/usr/bin/env node

/**
 * Merges the reports of the unit test shards into the reports one `yarn test:ci` run writes.
 *
 * Usage: unit-test-merge.js <shards dir> <shard count> <coverage dir> <junit file>
 *
 * Each of the `<shard count>` directories in `<shards dir>` is one shard's reports, laid out as the shard wrote them:
 * `coverage/unit/coverage-final.json` and `unit-test-reports/unit-tests.xml`. The merged coverage is written to
 * `<coverage dir>` with the reporters `jest.config.js` uses, and the merged junit report to `<junit file>`.
 */

const fs = require('fs');
const path = require('path');
const libCoverage = require('istanbul-lib-coverage');
const libReport = require('istanbul-lib-report');
const reports = require('istanbul-reports');

const COVERAGE_FILE = path.join('coverage', 'unit', 'coverage-final.json');
const JUNIT_FILE = path.join('unit-test-reports', 'unit-tests.xml');
const COVERAGE_REPORTERS = ['json', 'text-summary', 'html'];
const JUNIT_COUNTS = ['tests', 'failures', 'errors'];

const mergeCoverage = (files, dir) => {
  // A file that no test in a shard loaded is reported with `all: true`, and merging keeps the coverage of the shards that loaded it
  const coverageMap = libCoverage.createCoverageMap({});

  files.forEach((file) => coverageMap.merge(JSON.parse(fs.readFileSync(file, 'utf8'))));

  const context = libReport.createContext({ coverageMap, dir });

  COVERAGE_REPORTERS.forEach((reporter) => reports.create(reporter).execute(context));
};

const attributes = (tag) => Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));

const mergeJunit = (files, out) => {
  const totals = {
    tests: 0, failures: 0, errors: 0, time: 0
  };
  const suites = files.map((file) => {
    const xml = fs.readFileSync(file, 'utf8');
    const open = xml.match(/<testsuites\b([^>]*?)(\/?)>/);

    if (!open) {
      throw new Error(`${ file } has no <testsuites> element`);
    }

    const attrs = attributes(open[1]);

    JUNIT_COUNTS.forEach((name) => {
      totals[name] += Number(attrs[name] || 0);
    });
    totals.time += Number(attrs.time || 0);

    return open[2] ? '' : xml.slice(open.index + open[0].length, xml.lastIndexOf('</testsuites>')).replace(/^\n+|\s+$/g, '');
  });

  const header = `<testsuites name="jest tests" ${ JUNIT_COUNTS.map((name) => `${ name }="${ totals[name] }"`).join(' ') } time="${ +totals.time.toFixed(3) }">`;

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, ['<?xml version="1.0" encoding="UTF-8"?>', header, ...suites.filter(Boolean), '</testsuites>', ''].join('\n'));
};

const [shardsDir, shardCount, coverageDir, junitFile] = process.argv.slice(2);

if (!shardsDir || !shardCount || !coverageDir || !junitFile) {
  console.error('Usage: unit-test-merge.js <shards dir> <shard count> <coverage dir> <junit file>');
  process.exit(1);
}

const shards = fs.readdirSync(shardsDir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((shard) => path.join(shardsDir, shard));

if (shards.length !== Number(shardCount)) {
  console.error(`Expected the reports of ${ shardCount } shards in ${ shardsDir }, found ${ shards.length }`);
  process.exit(1);
}

mergeCoverage(shards.map((shard) => path.join(shard, COVERAGE_FILE)), coverageDir);
mergeJunit(shards.map((shard) => path.join(shard, JUNIT_FILE)), junitFile);
console.log(`Merged the reports of ${ shards.length } shards`);
