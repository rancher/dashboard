import jsyaml from 'js-yaml';
import Papa from 'papaparse';

const YAML = /\.ya?ml$/;
const CSV = /\.csv$/;
const MARKDOWN = /\.md$/;
const FRONT_MATTER = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/;
// The same files the `worker-loader` rule matched, so that an import written for it keeps working
const WEB_WORKER = /web-worker\.[a-z-]+\.js$/i;

const cleanId = (id) => id.split('?')[0];

/**
 * Imports of yaml (for example translations) and csv files yield their parsed contents as the default export, and
 * imports of markdown yield `{ body }`, as their webpack loaders did
 */
export function rancherLoaders() {
  return {
    name: 'rancher:loaders',

    transform(code, id) {
      const file = cleanId(id);

      if (YAML.test(file)) {
        return { code: `export default ${ JSON.stringify(jsyaml.load(code)) };`, map: null };
      }

      if (CSV.test(file)) {
        const { data } = Papa.parse(code, {
          dynamicTyping: true, header: true, skipEmptyLines: true
        });

        return { code: `export default ${ JSON.stringify(data) };`, map: null };
      }

      if (MARKDOWN.test(file)) {
        const body = code.replace(FRONT_MATTER, '');

        return { code: `export const body = ${ JSON.stringify(body) };\nexport default { body };`, map: null };
      }
    },
  };
}

/**
 * Imports of `web-worker.<name>.js` yield an inlined Worker constructor as their default export, as the
 * `worker-loader` rule they were written for did. The shell's own workers ask Vite for that directly, with a
 * `?worker&inline` query, but a package built by the shell may still be written for the loader, and nothing else
 * in the build would give those imports a default export.
 */
export function webWorkerLoader() {
  return {
    name: 'rancher:web-worker-loader',
    // Vite resolves an import itself before any plugin that has not asked to go first
    enforce: 'pre',

    async resolveId(source, importer, options) {
      if (!WEB_WORKER.test(source)) {
        return null;
      }

      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });

      return resolved ? `${ resolved.id }?worker&inline` : null;
    },
  };
}
