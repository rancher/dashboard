import type { StorybookConfigWebpack } from '@storybook/builder-webpack5';
import NodePolyfillPlugin from 'node-polyfill-webpack-plugin';
import fs from 'fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'path';
import webpack from 'webpack';
import remarkGfm from 'remark-gfm';
import { colorUsage, unpaintedVariables } from './color-usage';

// Storybook loads this file as ESM, which has no `__dirname` or `require`
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const baseFolder = path.resolve(__dirname, '..', '..');

const sassLoader = {
  loader:  'sass-loader',
  options: {
    additionalData: `@use "sass:math"; @import '~shell/assets/styles/app.scss';`,
    sassOptions:    {
      importer: (url, prev, done) => {
        if (url.indexOf('~/') === 0) {
          const file = path.resolve(baseFolder, url.substr(2));

          return fs.exists(file, (ok) => {
            if (ok) {
              return done({ file });
            }

            return done(null);
          });
        } else if (url.indexOf('@/node_modules') === 0) {
          return done({ file: path.resolve(baseFolder, url.substr(2)) });
        }

        done(null);
      }
    }
  },
};

/**
 * Replace js-modal and xterm imports with absolute paths
 * @param resource
 */
const replaceModulePath = (resource) => {
  const modulePathSplit = resource.request.split('!');
  const modulePath = modulePathSplit.pop();

  if (modulePath) {
    const match = modulePath.match(/node_modules\/(.*)/);

    if (match) {
      modulePathSplit.push(path.join(baseFolder, match[0]));
    } else {
      modulePathSplit.push(modulePath);
    }

    resource.request = modulePathSplit.join('!');
  }
};

/**
 * Add aliases
 * https://storybook.js.org/docs/writing-stories/mocking-data-and-modules/mocking-modules#builder-aliases
 */
const webpackAliases = {
  '~':           baseFolder,
  '@':           baseFolder,
  '@shell':      path.join(baseFolder, 'shell'),
  '@components': path.join(baseFolder, 'pkg', 'rancher-components', 'src', 'components'),
  '~shell':      path.join(baseFolder, 'shell'),
};

// Storybook's TypeScript loader emits CommonJS imports while the vendored Emacs
// keymap uses ESM imports. Resolve both to the same CodeMirror modules so their
// extension values share one @codemirror/state instance.
const codemirrorAliases = Object.fromEntries([
  'autocomplete', 'commands', 'lang-json', 'lang-yaml', 'language', 'search', 'state', 'view'
].map((name) => {
  const packageName = `@codemirror/${ name }`;

  return [`${ packageName }$`, require.resolve(packageName).replace(/\.cjs$/, '.js')];
}));

const webpackLoaders = [
  {
    test:    /\.scss$/,
    use:     ['style-loader', 'css-loader', sassLoader],
    include: baseFolder,
  },
  // Map YAML to JSON
  {
    test:    /\.ya?ml$/i,
    loader:  'js-yaml-loader',
    options: { name: '[path][name].[ext]' },
  }
];

const webpackPlugins = [
  // `process` is opt-in, and Storybook 9+ no longer provides it. `shell/plugins/shortkey.js` reads `process.env`
  new NodePolyfillPlugin({ additionalAliases: ['process'] }) as any,
  // BREAKING CHANGE: webpack < 5 used to include polyfills for node.js core modules by default.
  new webpack.NormalModuleReplacementPlugin(/js-modal|xterm|diff2html/, replaceModulePath),
  new webpack.DefinePlugin({
    __COLOR_USAGE__:         JSON.stringify(colorUsage(baseFolder)),
    __UNPAINTED_VARIABLES__: JSON.stringify(unpaintedVariables(baseFolder)),
  }),
];

const config: StorybookConfigWebpack = {
  // Storybook no longer publishes a Vue 3 webpack framework, see ./vue3-webpack5/preset.mjs
  framework:  path.join(__dirname, 'vue3-webpack5'),
  staticDirs: ['../public', '../../shell/assets'],
  stories:    [
    '../src/**/*.mdx',
    '../src/**/*.stories.@(js|jsx|mjs|ts|tsx)'
  ],
  storySorts: [
    (a, b) => {
      const order = ['Welcome', 'Foundation', 'Form', 'Components', 'Examples'];
      const rank = (title: string) => {
        const index = order.indexOf(title.split('/')[0]);

        return index === -1 ? order.length : index;
      };

      if (a.title === b.title) {
        return 0;
      }

      return rank(a.title) - rank(b.title) || a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
    },
  ],
  addons: [
    '@storybook/addon-onboarding',
    '@storybook/addon-links',
    '@storybook/addon-webpack5-compiler-babel',
    '@storybook/addon-themes',
    'storybook-addon-pseudo-states',
    // Serves the component and docs tools to AI agents at /mcp. Its test tools need `@storybook/addon-vitest`, which only works with Vite
    '@storybook/addon-mcp',
    // Add support for table generation from markdown using MDX files
    {
      name:    '@storybook/addon-docs',
      options: { mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } } },
    },
  ],
  core:         { disableTelemetry: true },
  docs:         {},
  // https://storybook.js.org/docs/builders/webpack#import-a-custom-webpack-configuration
  webpackFinal: (config: webpack.Configuration) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...config.resolve?.alias,
        ...webpackAliases,
        ...codemirrorAliases,
      }
    },
    module: {
      ...config.module,
      rules: [
        ...config.module?.rules || [],
        ...webpackLoaders,
      ],
    },
    plugins: [
      ...config.plugins || [],
      ...webpackPlugins,
    ]
  }),
};

export default config;
