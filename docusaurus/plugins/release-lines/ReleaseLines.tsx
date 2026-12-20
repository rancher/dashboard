// The release line table on the versioning page, generated from branches-metadata.json

import ROWS from '../../.docusaurus/release-lines.json'

const STATUS_LABELS = {
  development: 'In development',
  ga:          'Supported (GA)',
  supported:   'Supported',
  eol:         'End of life',
};

const Code = ({ value }) => (value ? <code>{ value }</code> : <span>—</span>);

const ReleaseLines = () => (
  <table>
    <thead>
      <tr>
        <th>Rancher</th>
        <th>Status</th>
        <th>Shell versions</th>
        <th>Rancher versions</th>
        <th>npm dist-tags</th>
        <th>Branch</th>
      </tr>
    </thead>
    <tbody>
      { ROWS.map((row) => (
        <tr key={ row.branch }>
          <td><strong>{ row.line }</strong></td>
          <td>{ STATUS_LABELS[row.status] }</td>
          <td><Code value={ row.supportedShell } /></td>
          <td><Code value={ row.supportedRancher } /></td>
          <td>{ row.distTags.length ? row.distTags.map((tag, i) => <span key={ tag }>{ i ? ', ' : '' }<code>{ tag }</code></span>) : '—' }</td>
          <td><code>{ row.branch }</code></td>
        </tr>
      )) }
    </tbody>
  </table>
);

export default ReleaseLines;
