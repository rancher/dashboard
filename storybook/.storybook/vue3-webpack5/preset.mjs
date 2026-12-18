/**
 * Storybook framework for Vue 3 built with webpack.
 *
 * Storybook 9 dropped `@storybook/vue3-webpack5` in favour of Vite. This recreates it from the packages that are
 * still published: the webpack builder and the Vue 3 renderer, plus the `vue-loader` setup that
 * `@storybook/preset-vue3-webpack` used to add. Storybook loads presets as ESM, so this file must be `.mjs`.
 */
import { createRequire } from 'node:module';
import { VueLoaderPlugin } from 'vue-loader';
import webpack from 'webpack';

const require = createRequire(import.meta.url);

export const core = async(config) => ({
  ...config,
  builder:  import.meta.resolve('@storybook/builder-webpack5'),
  renderer: import.meta.resolve('@storybook/vue3/preset'),
});

// TypeScript is compiled by ts-loader below, so the babel compiler addon only handles JavaScript
export const typescript = async(config) => ({ ...config, skipCompiler: true });

export const webpackFinal = async(config) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    new VueLoaderPlugin(),
    new webpack.DefinePlugin({
      __VUE_OPTIONS_API__:                     JSON.stringify(true),
      __VUE_PROD_DEVTOOLS__:                   JSON.stringify(true),
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: JSON.stringify(true),
    }),
  ],
  module: {
    ...config.module,
    rules: [
      ...(config.module?.rules ?? []),
      {
        test: /\.vue$/, loader: require.resolve('vue-loader'), options: {}
      },
      {
        test: /\.ts$/,
        use:  [{ loader: require.resolve('ts-loader'), options: { transpileOnly: true, appendTsSuffixTo: [/\.vue$/] } }],
      },
      {
        test: /\.tsx$/,
        use:  [{ loader: require.resolve('ts-loader'), options: { transpileOnly: true, appendTsxSuffixTo: [/\.vue$/] } }],
      },
    ],
  },
  resolve: {
    ...config.resolve,
    extensions: [...(config.resolve?.extensions ?? []), '.vue'],
    alias:      {
      ...config.resolve?.alias,
      vue$: require.resolve('vue/dist/vue.esm-bundler.js'),
    },
  },
});
