// Docusaurus plugin
//
// Builds the release line table on the versioning page from branches-metadata.json, so the
// page changes whenever the metadata does. The site is only deployed from master, so the copy
// read here is master's, which is the authoritative one.
const fs = require('fs');
const path = require('path');
const { releaseLines } = require('./release-lines');

export default async function releaseLinesPlugin(context) {
  const metadataFile = path.resolve(context.siteDir, '..', 'branches-metadata.json');

  return {
    name: 'release-lines-generator',

    getPathsToWatch() {
      return [metadataFile];
    },

    contentLoaded() {
      const rows = releaseLines(JSON.parse(fs.readFileSync(metadataFile, 'utf8')));

      fs.mkdirSync(context.generatedFilesDir, { recursive: true });
      fs.writeFileSync(path.join(context.generatedFilesDir, 'release-lines.json'), JSON.stringify(rows));
    }
  };
}
