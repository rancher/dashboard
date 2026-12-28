import fs from 'fs';
import os from 'os';
import path from 'path';
import { parseSync } from '@babel/core';
import { MagicString } from 'vue/compiler-sfc';
import { defineAsyncComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { loadChunksOnDemand } from '@shell/pkg/chunk-loader.mjs';

const NAME = 'pkg-1.0.0';
const ENTRY = `${ NAME }.umd.min.js`;

const CHUNKS = [
  {
    fileName:  ENTRY,
    isEntry:   true,
    imports:   ['pkg.initial.js', 'vue'],
    moduleIds: ['/pkg/index.js'],
    code:      `const initial = require('./pkg.initial.js');
const vue = require('vue');
exports.default = function(plugin) {
  plugin.shared = initial.shared();
  plugin.vue = vue.version;
  plugin.load = () => Promise.resolve().then(() => require('./pkg.lazy.js'));
  plugin.loadMissing = () => Promise.resolve().then(() => require('./pkg.missing.js'));
};`,
  },
  {
    fileName: 'pkg.initial.js', isEntry: false, imports: [], moduleIds: ['/pkg/initial.js'], code: 'exports.shared = function() { return \'shared\'; };'
  },
  {
    fileName: 'pkg.lazy.js', isEntry: false, imports: ['pkg.util.js'], moduleIds: ['/pkg/lazy.js'], code: 'const util = require(\'./pkg.util.js\');\nexports.default = \'lazy \' + util.util;\nexports.strict = util.strict;'
  },
  {
    fileName: 'pkg.util.js', isEntry: false, imports: [], moduleIds: ['/pkg/util.js'], code: 'exports.util = \'util\';\nexports.strict = (function() { return this === undefined; })();'
  },
];

const parse = (code: string) => {
  const parsed = parseSync(code, {
    sourceType: 'module', configFile: false, babelrc: false, parserOpts: { plugins: ['estree'] }
  });

  if (!parsed) {
    throw new Error('Could not parse the code');
  }

  return parsed.program;
};

const context = {
  parse,
  error: (message: string) => {
    throw new Error(message);
  },
};

const runEntry = (dir: string, src?: string) => {
  Object.defineProperty(document, 'currentScript', { value: src ? { src } : null, configurable: true });
  new Function(fs.readFileSync(path.join(dir, ENTRY), 'utf8'))(); // eslint-disable-line no-new-func
};

const runAppendedScripts = (dir: string, appended: string[] = [], sources: string[] = []) => jest.spyOn(document.head, 'appendChild').mockImplementation((element: any) => {
  const file = element.src.split('/').pop();

  appended.push(file);
  sources.push(element.src);
  if (fs.existsSync(path.join(dir, file))) {
    new Function(fs.readFileSync(path.join(dir, file), 'utf8'))(); // eslint-disable-line no-new-func
    element.onload();
  } else {
    element.onerror();
  }

  return element;
});

describe('fx: loadChunksOnDemand', () => {
  let dir: string;
  let appended: string[];
  let sources: string[];

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rancher-chunks-'));
    appended = [];
    sources = [];

    const plugin: any = loadChunksOnDemand(NAME, ENTRY, { vue: 'Vue' });
    const bundle: Record<string, any> = {};

    CHUNKS.forEach(({ code, ...chunk }) => {
      const rendered = plugin.renderChunk.call(context, code, chunk, {}, { magicString: new MagicString(code) }).toString();

      bundle[chunk.fileName] = { type: 'chunk', ...chunk };
      fs.writeFileSync(path.join(dir, chunk.fileName), `${ rendered }//# sourceMappingURL=${ chunk.fileName }.map\n`);
      fs.writeFileSync(path.join(dir, `${ chunk.fileName }.map`), JSON.stringify({
        version: 3, sources: [chunk.fileName], names: [], mappings: 'AAAA'
      }));
    });

    plugin.generateBundle({}, bundle);
    plugin.writeBundle({ dir }, bundle);

    (window as any).Vue = { version: '3' };
    runAppendedScripts(dir, appended, sources);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
    delete (window as any)[NAME];
    delete (window as any).Vue;
    delete (self as any).__rancherExtensionChunks;
  });

  it('should make the entry, and the chunks it imports, one script', () => {
    expect(fs.readdirSync(dir).sort()).toStrictEqual([ENTRY, `${ ENTRY }.map`, 'pkg.lazy.js', 'pkg.lazy.js.map', 'pkg.util.js', 'pkg.util.js.map']);
  });

  it('should give the script a sourcemap of each part', () => {
    const map = JSON.parse(fs.readFileSync(path.join(dir, `${ ENTRY }.map`), 'utf8'));

    expect(map.sections.map((section: any) => section.map.sources)).toStrictEqual([['pkg.initial.js'], [ENTRY]]);
  });

  it('should set the entry module on window when the script runs', () => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);

    expect(plugin.shared).toStrictEqual('shared');
    expect(plugin.vue).toStrictEqual('3');
    expect(appended).toStrictEqual([]);
  });

  it('should load a lazy chunk, and the chunks it needs, when it is imported', async() => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);

    expect((await plugin.load()).default).toStrictEqual('lazy util');
    expect(appended.sort()).toStrictEqual(['pkg.lazy.js', 'pkg.util.js']);
  });

  it('should mark a lazily imported module as an ES module', async() => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);

    expect((await plugin.load()).__esModule).toStrictEqual(true);
  });

  it('should keep the ES module mark out of the module\'s keys', async() => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);

    expect(Object.keys(await plugin.load())).toStrictEqual(['default', 'strict']);
  });

  it('should load a chunk once', async() => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);
    await Promise.all([plugin.load(), plugin.load()]);
    await plugin.load();

    expect(appended.sort()).toStrictEqual(['pkg.lazy.js', 'pkg.util.js']);
  });

  it('should run chunk code in strict mode', async() => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);

    expect((await plugin.load()).strict).toStrictEqual(true);
  });

  it('should reject a module the package does not have', async() => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);

    await expect(plugin.loadMissing()).rejects.toThrow("Cannot find module './pkg.missing.js'");
  });

  it('should reject when a chunk cannot be loaded, and load it when asked again', async() => {
    const plugin: any = {};
    const util = fs.readFileSync(path.join(dir, 'pkg.util.js'), 'utf8');

    runEntry(dir);
    (window as any)[NAME].default(plugin);
    fs.rmSync(path.join(dir, 'pkg.util.js'));

    await expect(plugin.load()).rejects.toThrow(/Could not load .*pkg\.util\.js$/);

    fs.writeFileSync(path.join(dir, 'pkg.util.js'), util);

    expect((await plugin.load()).default).toStrictEqual('lazy util');
  });

  it('should reject when a chunk script runs but does not register itself', async() => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);
    fs.writeFileSync(path.join(dir, 'pkg.util.js'), '/* not a chunk */');

    await expect(plugin.load()).rejects.toThrow(/Could not load .*pkg\.util\.js$/);
  });

  it('should load chunks from beside the script, whatever its query string', async() => {
    const plugin: any = {};

    runEntry(dir, 'https://rancher.example/plugin/pkg-1.0.0.umd.min.js?ref=a/b');
    (window as any)[NAME].default(plugin);
    await plugin.load();

    expect(sources.sort()).toStrictEqual(['https://rancher.example/plugin/pkg.lazy.js', 'https://rancher.example/plugin/pkg.util.js']);
  });
});

describe('fx: loadChunksOnDemand with a top-level await', () => {
  const AWAITING_CHUNKS = [
    {
      fileName:  ENTRY,
      isEntry:   true,
      imports:   [],
      moduleIds: ['/pkg/index.js'],
      code:      'exports.default = function(plugin) {\n  plugin.load = () => Promise.resolve().then(() => require(\'./pkg.page.js\'));\n  plugin.read = () => Promise.resolve().then(() => require(\'./pkg.page.js\').default);\n  plugin.loadFlaky = () => Promise.resolve().then(() => require(\'./pkg.flaky.js\'));\n};',
    },
    {
      fileName: 'pkg.page.js', isEntry: false, imports: ['pkg.ready.js'], moduleIds: ['/pkg/page.js'], code: 'const ready = require(\'./pkg.ready.js\');\nexports.default = \'page \' + ready.value;'
    },
    {
      fileName: 'pkg.ready.js', isEntry: false, imports: [], moduleIds: ['/pkg/ready.js'], code: 'exports.value = __rancherTopLevelAwait( Promise.resolve(\'ready\'));'
    },
    {
      fileName: 'pkg.flaky.js', isEntry: false, imports: [], moduleIds: ['/pkg/flaky.js'], code: 'exports.value = __rancherTopLevelAwait( self.flakyRan ? Promise.resolve(\'ready\') : (self.flakyRan = true, Promise.reject(new Error(\'not ready\'))));'
    },
  ];

  let dir: string;

  const build = (chunks: typeof AWAITING_CHUNKS) => {
    const plugin: any = loadChunksOnDemand(NAME, ENTRY);
    const bundle: Record<string, any> = {};
    const meta = Object.fromEntries(chunks.map(({ code, ...chunk }) => [chunk.fileName, chunk]));

    plugin.transform.handler.call(context, 'export const value = await Promise.resolve(\'ready\');', '/pkg/ready.js', { moduleType: 'js' });
    plugin.transform.handler.call(context, 'export const value = await load();', '/pkg/flaky.js', { moduleType: 'js' });
    plugin.renderStart();
    chunks.forEach(({ code, ...chunk }) => {
      bundle[chunk.fileName] = { type: 'chunk', ...chunk };
      fs.writeFileSync(path.join(dir, chunk.fileName), plugin.renderChunk.call(context, code, chunk, {}, { chunks: meta, magicString: new MagicString(code) }).toString());
    });
    plugin.generateBundle.call(context, {}, bundle);
    plugin.writeBundle({ dir }, bundle);
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rancher-chunks-'));
    runAppendedScripts(dir);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
    delete (window as any)[NAME];
    delete (self as any).flakyRan;
    delete (self as any).__rancherExtensionChunks;
  });

  it('should hide a top-level await from the bundler, and leave the awaits in functions', () => {
    const plugin: any = loadChunksOnDemand(NAME, ENTRY);
    const code = 'export const value = await load();\nexport async function reload() {\n  return await load();\n}';

    expect(plugin.transform.handler.call(context, code, '/pkg/ready.js', { moduleType: 'js' }).code).toStrictEqual('export const value = __rancherTopLevelAwait( load());\nexport async function reload() {\n  return await load();\n}');
  });

  it.each([
    ['a module whose awaits are all in functions', 'export async function load() {\n  return await fetch();\n}', 'js'],
    ['a stylesheet', '.await { color: red; }', 'css'],
  ])('should leave %s as it is', (_, code, moduleType) => {
    const plugin: any = loadChunksOnDemand(NAME, ENTRY);

    expect(plugin.transform.handler.call(context, code, '/pkg/file', { moduleType })).toBeNull();
  });

  it('should wait for a chunk with a top-level await, in the chunks that import it', async() => {
    const plugin: any = {};

    build(AWAITING_CHUNKS);
    runEntry(dir);
    (window as any)[NAME].default(plugin);

    expect((await plugin.load()).default).toStrictEqual('page ready');
  });

  it('should wait for a chunk with a top-level await before an import reads it', async() => {
    const plugin: any = {};

    build(AWAITING_CHUNKS);
    runEntry(dir);
    (window as any)[NAME].default(plugin);

    expect(await plugin.read()).toStrictEqual('page ready');
  });

  it('should run a chunk with a top-level await again when its await rejected the first time', async() => {
    const plugin: any = {};

    build(AWAITING_CHUNKS);
    runEntry(dir);
    (window as any)[NAME].default(plugin);
    await expect(plugin.loadFlaky()).rejects.toThrow('not ready');

    expect((await plugin.loadFlaky()).value).toStrictEqual('ready');
  });

  it('should refuse a top-level await the package\'s index imports', () => {
    const [entry, , ready] = AWAITING_CHUNKS;

    expect(() => build([{ ...entry, imports: ['pkg.ready.js'] }, ready])).toThrow('The package\'s index imports a module with a top-level `await` (/pkg/ready.js)');
  });
});

describe('fx: loadChunksOnDemand with a chunk Vite removed for only holding CSS', () => {
  const CSS_CHUNKS = [
    {
      fileName:  ENTRY,
      isEntry:   true,
      imports:   [],
      moduleIds: ['/pkg/index.js'],
      code:      'exports.default = function(plugin) {\n  plugin.load = () => Promise.resolve().then(() => require(\'./pkg.styled.js\'));\n};',
    },
    {
      fileName: 'pkg.styled.js', isEntry: false, imports: [], moduleIds: ['/pkg/styled.js'], code: 'require(\'./pkg.shared.js\');\nexports.default = \'styled\';'
    },
    {
      fileName: 'pkg.shared.js', isEntry: false, imports: [], moduleIds: ['/pkg/shared.css'], code: ''
    },
  ];

  let dir: string;
  let appended: string[];

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rancher-chunks-'));
    appended = [];

    const plugin: any = loadChunksOnDemand(NAME, ENTRY);
    const bundle: Record<string, any> = {};

    plugin.renderStart();
    CSS_CHUNKS.forEach(({ code, ...chunk }) => {
      fs.writeFileSync(path.join(dir, chunk.fileName), plugin.renderChunk.call(context, code, chunk, {}, { chunks: {}, magicString: new MagicString(code) }).toString());
      bundle[chunk.fileName] = {
        type: 'chunk', ...chunk, imports: chunk.fileName === 'pkg.styled.js' ? ['pkg.shared.js'] : []
      };
    });
    plugin.generateBundle({}, bundle);
    delete bundle['pkg.shared.js'];
    fs.rmSync(path.join(dir, 'pkg.shared.js'));
    plugin.writeBundle({ dir }, bundle);
    runAppendedScripts(dir, appended);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
    delete (window as any)[NAME];
    delete (self as any).__rancherExtensionChunks;
  });

  it('should load a chunk that still requires it, without loading it', async() => {
    const plugin: any = {};

    runEntry(dir);
    (window as any)[NAME].default(plugin);

    expect((await plugin.load()).default).toStrictEqual('styled');
    expect(appended).toStrictEqual(['pkg.styled.js']);
  });
});

describe('fx: loadChunksOnDemand with a dynamic import', () => {
  const IMPORTING_CHUNKS = [
    {
      fileName:  ENTRY,
      isEntry:   true,
      imports:   [],
      moduleIds: ['/pkg/index.js'],
      code:      `const toModule = (value) => ({ default: value });
exports.default = function(plugin) {
  plugin.importCommonJS = () => Promise.resolve().then(() => toModule(require('./pkg.cjs.js').default));
  plugin.importFlaky = () => Promise.resolve().then(() => require('./pkg.flaky.js'));
  plugin.importComponent = () => Promise.resolve().then(() => require('./pkg.component.js'));
  plugin.importInReturnedFunction = () => Promise.resolve().then(() => () => Promise.resolve().then(() => require('./pkg.cjs.js')));
  plugin.requireExternal = () => Promise.resolve().then(() => toModule(require('vue')));
  plugin.importExternal = () => import('vue');
  plugin.importModuleGlobal = () => import('js-yaml');
  plugin.importMissingGlobal = () => import('jquery');
  plugin.importUrl = (url) => import(url);
};`,
    },
    {
      fileName: 'pkg.cjs.js', isEntry: false, imports: [], moduleIds: ['/pkg/cjs.js'], code: 'exports.default = function saveAs() {\n  return \'saved\';\n};'
    },
    {
      fileName: 'pkg.flaky.js', isEntry: false, imports: [], moduleIds: ['/pkg/flaky.js'], code: 'if (!self.flakyRan) {\n  self.flakyRan = true;\n  throw new Error(\'cannot run\');\n}\nexports.default = \'ran\';'
    },
    {
      fileName: 'pkg.component.js', isEntry: false, imports: [], moduleIds: ['/pkg/component.js'], code: 'exports.default = { name: \'DemoTab\', render() {\n  return \'demo tab\';\n} };'
    },
  ];

  let dir: string;
  let appended: string[];
  let plugin: any;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rancher-chunks-'));
    appended = [];
    plugin = {};

    const chunkLoader: any = loadChunksOnDemand(NAME, ENTRY, {
      vue: 'Vue', jquery: '$', 'js-yaml': '__jsyaml'
    });
    const bundle: Record<string, any> = {};

    chunkLoader.renderStart();
    IMPORTING_CHUNKS.forEach(({ code, ...chunk }) => {
      bundle[chunk.fileName] = { type: 'chunk', ...chunk };
      fs.writeFileSync(path.join(dir, chunk.fileName), chunkLoader.renderChunk.call(context, code, chunk, {}, { chunks: {}, magicString: new MagicString(code) }).toString());
    });
    chunkLoader.generateBundle.call(context, {}, bundle);
    chunkLoader.writeBundle({ dir }, bundle);

    (window as any).Vue = { version: '3' };
    (window as any).__jsyaml = { __esModule: true, load: 'load' };
    runAppendedScripts(dir, appended);
    runEntry(dir);
    (window as any)[NAME].default(plugin);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
    delete (window as any)[NAME];
    delete (window as any).Vue;
    delete (window as any).__jsyaml;
    delete (self as any).flakyRan;
    delete (self as any).__rancherExtensionChunks;
  });

  const entryCode = () => fs.readFileSync(path.join(dir, ENTRY), 'utf8');

  it('should load the chunk before the import reads the module', async() => {
    const imported = await plugin.importCommonJS();

    expect(imported.default()).toStrictEqual('saved');
  });

  it('should render a lazily imported component through defineAsyncComponent', async() => {
    const DemoTab = defineAsyncComponent(plugin.importComponent);
    const wrapper = mount({ render: () => h(DemoTab) });

    await flushPromises();

    expect(wrapper.text()).toStrictEqual('demo tab');
  });

  it('should load the chunk once for imports made while it loads', async() => {
    await Promise.all([plugin.importCommonJS(), plugin.importCommonJS()]);

    expect(appended).toStrictEqual(['pkg.cjs.js']);
  });

  it('should not load a chunk required only inside a function the import returns', async() => {
    await plugin.importInReturnedFunction();

    expect(appended).toStrictEqual([]);
  });

  it('should run a chunk again when it threw the first time', async() => {
    await expect(plugin.importFlaky()).rejects.toThrow('cannot run');

    expect((await plugin.importFlaky()).default).toStrictEqual('ran');
  });

  it.each([
    ['default', { version: '3' }],
    ['version', '3'],
  ])('should give an import of an external module its global, with its %p', async(property, value) => {
    const imported = await plugin.importExternal();

    expect(imported[property]).toStrictEqual(value);
  });

  it('should give an import of an external module whose global is an ES module that global', async() => {
    expect(await plugin.importModuleGlobal()).toStrictEqual({ __esModule: true, load: 'load' });
  });

  it('should reject an import of an external module whose global is not set', async() => {
    await expect(plugin.importMissingGlobal()).rejects.toThrow("Cannot find module 'jquery'");
  });

  it('should leave the import of anything else to the browser', () => {
    expect(entryCode()).toContain('plugin.importUrl = (url) => import(url);');
  });

  it('should not load an external module the import requires as a chunk', async() => {
    await plugin.requireExternal();

    expect(appended).toStrictEqual([]);
  });
});
