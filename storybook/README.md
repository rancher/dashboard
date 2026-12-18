# Rancher Storybook

Component documentation for the Rancher Dashboard, built with Storybook and webpack.

- Run locally: `yarn storybook` from the repository root, then open http://localhost:6006
- Build: `yarn build-storybook` from the repository root

## Webpack framework

Storybook 9 removed its Vue 3 webpack framework (`@storybook/vue3-webpack5`) in favour of Vite. To keep building with
webpack, like the dashboard itself, `.storybook/vue3-webpack5/preset.mjs` recreates it from the webpack builder and the
Vue 3 renderer. `.storybook/main.ts` points `framework` at that folder.

## MCP server

`@storybook/addon-mcp` serves the component and docs tools to AI agents at http://localhost:6006/mcp while
`yarn storybook` is running. Its test tools are not available, as they need `@storybook/addon-vitest`, which only works
with Vite.
