import fs from 'fs';
import path from 'path';

// Lives here rather than next to the plugin because root jest ignores docusaurus/
const { STATUS, releaseLines } = require('../../../../docusaurus/plugins/release-lines/release-lines');

const live = (version: string, supportedShell: string, supportedRancher = '>= 2.10.0') => ({
  milestone: { version, eol: false },
  shell:     { supportedShell, supportedRancher }
});

const retired = (version: string) => ({ milestone: { version, eol: true } });

describe('releaseLines', () => {
  it('marks master as the line in development, tagged latest-pre-release', () => {
    const rows = releaseLines({ branches: { master: live('v2.18.0', '>= 218.0.0 < 221.0.0', '>= 2.18.0-0') } });

    expect(rows).toStrictEqual([{
      line: '2.18', branch: 'master', status: STATUS.DEVELOPMENT, supportedShell: '>= 218.0.0 < 221.0.0', supportedRancher: '>= 2.18.0-0', distTags: ['latest-pre-release']
    }]);
  });

  it('picks the highest live release line as GA by number, not by file order', () => {
    const rows = releaseLines({
      branches: {
        'release-2.9':  live('v2.9.5', '>= 3.0.0 < 4.0.0'),
        'release-2.17': live('v2.17.1', '>= 217.0.0 < 220.0.0'),
        'release-2.10': live('v2.10.3', '>= 3.0.0 < 4.0.0'),
      }
    });

    expect(rows.map((row: any) => [row.line, row.status])).toStrictEqual([
      ['2.17', STATUS.GA], ['2.10', STATUS.SUPPORTED], ['2.9', STATUS.SUPPORTED]
    ]);
  });

  it('tags a release-line Shell with its line, and the GA line also with latest', () => {
    const rows = releaseLines({
      branches: {
        'release-2.18': live('v2.18.0', '>= 218.0.0 < 221.0.0'),
        'release-2.17': live('v2.17.3', '>= 217.0.0 < 220.0.0'),
      }
    });

    expect(rows.map((row: any) => row.distTags)).toStrictEqual([['rancher-2.18', 'latest'], ['rancher-2.17']]);
  });

  it('gives a line whose Shell range does not start at its own major no line tag', () => {
    const rows = releaseLines({ branches: { 'release-2.18': live('v2.18.1', '>= 217.0.0 < 220.0.0') } });

    expect(rows.map((row: any) => row.distTags)).toStrictEqual([['latest']]);
  });

  it('gives a pre-scheme line (3.x Shell) no line tag', () => {
    const rows = releaseLines({ branches: { 'release-2.15': live('v2.15.6', '>= 3.0.0 < 4.0.0'), 'release-2.16': live('v2.16.2', '>= 3.0.0 < 4.0.0') } });

    expect(rows.map((row: any) => row.distTags)).toStrictEqual([['latest'], []]);
  });

  it('keeps an end-of-life line as a row, never GA and untagged, even when it is the highest', () => {
    const rows = releaseLines({ branches: { 'release-2.17': retired('v2.17.9'), 'release-2.16': live('v2.16.2', '>= 3.0.0 < 4.0.0') } });

    expect(rows.map((row: any) => [row.line, row.status, row.distTags])).toStrictEqual([
      ['2.17', STATUS.EOL, []], ['2.16', STATUS.GA, ['latest']]
    ]);
  });

  it('lets an end-of-life line have no shell block', () => {
    const rows = releaseLines({ branches: { 'release-2.11': retired('v2.11.19') } });

    expect(rows).toStrictEqual([{
      line: '2.11', branch: 'release-2.11', status: STATUS.EOL, supportedShell: null, supportedRancher: null, distTags: []
    }]);
  });

  it('ignores patch branches', () => {
    const rows = releaseLines({ branches: { 'release-2.7.11': live('v2.7.11', '>= 1.0.0'), 'release-2.6.3-patch1': live('v2.6.3', '>= 1.0.0') } });

    expect(rows).toStrictEqual([]);
  });

  it.each([
    ['no shell block', { milestone: { version: 'v2.17.0', eol: false } }],
    ['no supportedShell', { milestone: { version: 'v2.17.0', eol: false }, shell: { supportedRancher: '>= 2.17.0-0' } }],
    ['no supportedRancher', { milestone: { version: 'v2.17.0', eol: false }, shell: { supportedShell: '>= 217.0.0 < 220.0.0' } }],
  ])('fails, naming the branch, for a live line with %s', (_case, entry) => {
    expect(() => releaseLines({ branches: { 'release-2.17': entry } })).toThrow('release-2.17 is not end of life');
  });

  it('fails when master\'s milestone names no line', () => {
    expect(() => releaseLines({ branches: { master: live('next', '>= 217.0.0 < 220.0.0') } })).toThrow('master\'s milestone.version "next"');
  });

  it('fails when there is no branches object', () => {
    expect(() => releaseLines({})).toThrow('no "branches" object');
  });

  it('accepts the real branches-metadata.json, with master and one GA line', () => {
    const metadata = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../../branches-metadata.json'), 'utf8'));
    const rows = releaseLines(metadata);

    expect(rows.filter((row: any) => row.status === STATUS.DEVELOPMENT)).toHaveLength(1);
    expect(rows.filter((row: any) => row.status === STATUS.GA)).toHaveLength(1);
  });
});
