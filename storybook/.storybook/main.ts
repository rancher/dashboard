import type { StorybookConfig } from '@storybook/vue3-vite';
import { fileURLToPath } from 'node:url';
import path from 'path';
import remarkGfm from 'remark-gfm';
import { colorUsage, unpaintedVariables } from './color-usage';

// Storybook loads this file as ESM, which has no `__dirname`
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const baseFolder = path.resolve(__dirname, '..', '..');
const shellFolder = path.join(baseFolder, 'shell');
const componentsFolder = path.join(baseFolder, 'pkg', 'rancher-components', 'src', 'components');

/**
 * Add aliases
 * https://storybook.js.org/docs/writing-stories/mocking-data-and-modules/mocking-modules#builder-aliases
 */
const aliases = [
  { find: '~shell', replacement: shellFolder },
  { find: '@shell', replacement: shellFolder },
  { find: '~@shell', replacement: shellFolder },
  { find: '@components', replacement: componentsFolder },
  { find: '~@components', replacement: componentsFolder },
  { find: '~@rancher/icons', replacement: path.join(baseFolder, 'node_modules', '@rancher', 'icons') },
  { find: /^(\.\/)?node_modules\//, replacement: `${ path.join(baseFolder, 'node_modules') }/` },
  { find: '~', replacement: baseFolder },
  { find: '@', replacement: baseFolder },
];

const config: StorybookConfig = {
  framework: {
    name:    '@storybook/vue3-vite',
    options: { builder: { viteConfigPath: null } },
  },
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
    '@storybook/addon-themes',
    'storybook-addon-pseudo-states',
    // Serves the component and docs tools to AI agents at /mcp. Its test tools need `@storybook/addon-vitest`
    '@storybook/addon-mcp',
    // Add support for table generation from markdown using MDX files
    {
      name:    '@storybook/addon-docs',
      options: { mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } } },
    },
  ],
  core:      { disableTelemetry: true },
  docs:      {},
  viteFinal: async(config) => {
    const { mergeConfig } = await import('vite');
    const { default: vue } = await import('@vitejs/plugin-vue');
    const { rancherLoaders } = await import('../../shell/vite/loaders.mjs');
    const { vueParenthesisedDefaultExport } = await import('../../shell/vite/vue-compat.mjs');

    const plugins = [
      vueParenthesisedDefaultExport(),
      vue(),
      rancherLoaders(),
      ...config.plugins || [],
    ];

    return mergeConfig({ ...config, plugins }, {
      define: {
        __COLOR_USAGE__:         JSON.stringify(colorUsage(baseFolder)),
        __UNPAINTED_VARIABLES__: JSON.stringify(unpaintedVariables(baseFolder)),
      },
      resolve: {
        alias:      aliases,
        dedupe:     ['vue', 'vuex'],
        extensions: ['.mjs', '.js', '.jsx', '.vue', '.json', '.tsx', '.ts', '.scss'],
      },
      css: {
        preprocessorOptions: {
          scss: {
            additionalData:      `@use "sass:math"; @import '~shell/assets/styles/app.scss';`,
            silenceDeprecations: ['import', 'global-builtin', 'color-functions'],
          },
        },
      },
    });
  },
};

export default config;
