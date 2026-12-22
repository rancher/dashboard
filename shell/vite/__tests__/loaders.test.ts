import { rancherLoaders, webWorkerLoader } from '@shell/vite/loaders.mjs';

const transform = (code: string, id: string) => (rancherLoaders() as any).transform(code, id).code;

const IMPORTER = '/app/pkg/a/utils/kubectl.ts';
const resolveId = (source: string, resolved: string | null = `/app/pkg/a/workers/${ source.split('/').pop() }`) => {
  const resolve = jest.fn().mockResolvedValue(resolved === null ? null : { id: resolved });
  const plugin = webWorkerLoader() as any;

  return { resolve, id: plugin.resolveId.call({ resolve }, source, IMPORTER, {}) };
};

describe('fx: rancherLoaders', () => {
  it.each([
    ['front matter', '---\ntitle: A\n---\n# Body\n', '# Body\n'],
    ['front matter after a byte order mark', '\uFEFF---\ntitle: A\n---\n# Body\n', '# Body\n'],
    ['front matter that ends the file', '---\ntitle: A\n---', ''],
    ['no front matter', '# Body\n', '# Body\n'],
  ])('should export the body of markdown with %s', (_, code, body) => {
    expect(transform(code, '/app/pkg/a/content/a.md')).toStrictEqual(`export const body = ${ JSON.stringify(body) };\nexport default { body };`);
  });

  it('should export csv rows with typed values', () => {
    expect(transform('a,b\n1,x\n\n', '/app/a.csv')).toStrictEqual('export default [{"a":1,"b":"x"}];');
  });

  it('should export the parsed contents of yaml', () => {
    expect(transform('a:\n  b: 1\n', '/app/shell/assets/translations/en-us.yaml')).toStrictEqual('export default {"a":{"b":1}};');
  });
});

describe('fx: webWorkerLoader', () => {
  it.each([
    ['a relative import', '../workers/web-worker.grep.js'],
    ['a hyphenated name', '../workers/web-worker.load-all.js'],
    ['an upper case name', '../workers/WEB-WORKER.GREP.JS'],
  ])('should ask Vite for an inlined worker given %s', async(_, source) => {
    const { resolve, id } = resolveId(source);

    await expect(id).resolves.toStrictEqual(`/app/pkg/a/workers/${ source.split('/').pop() }?worker&inline`);
    expect(resolve).toHaveBeenCalledWith(source, IMPORTER, { skipSelf: true });
  });

  it.each([
    ['a file that is not a worker', '../utils/parse.js'],
    ['a worker that already asks for the query', '../workers/web-worker.grep.js?worker&inline'],
    ['a name with a digit in it', '../workers/web-worker.grep2.js'],
    ['a package of the same name', 'web-worker.grep'],
  ])('should leave %s alone', async(_, source) => {
    const { resolve, id } = resolveId(source);

    await expect(id).resolves.toBeNull();
    expect(resolve).toHaveBeenCalledTimes(0);
  });

  it('should leave a worker it cannot resolve alone, so the resolution error is Vite\'s own', async() => {
    const { id } = resolveId('../workers/web-worker.gone.js', null);

    await expect(id).resolves.toBeNull();
  });
});
