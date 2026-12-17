# Rancher Storybook

Component documentation for the Rancher Dashboard, built with Storybook and Vite.

- Run locally: `yarn storybook` from the repository root, then open http://localhost:6006
- Build: `yarn build-storybook` from the repository root

## MCP server

`@storybook/addon-mcp` serves the component and docs tools to AI agents at http://localhost:6006/mcp while
`yarn storybook` is running. Its test tools are not available, as they need `@storybook/addon-vitest`, which is not
installed.
