# Rancher Dashboard
Rancher Dashboard is the UI that powers [Rancher](https://www.rancher.com/products/rancher).

Rancher Dashboard supports an extension mechanism that allows developers to independently provide additional functionality to Rancher. You can learn more from our [Rancher Extensions Docs](https://extensions.rancher.io).

# What is it?

Rancher Dashboard provides a sophisticated UI for managing Kubernetes clusters and Workloads.

<img src="docusaurus/docs/internal/getting-started/screenshots/home.png" />

## Internal Developer Docs

These docs are intended only for Dashboard UI developers.

If you're building extensions, please see: https://extensions.rancher.io.

For internal documentation, see [Rancher UI Internal Documentation](https://extensions.rancher.io/internal/docs).

## Contributing

We welcome external contributions - please refer to the internal documentation above.

Using AI tools to help write your PR is acceptable, but as the author, you are responsible for understanding every change. Listing AI tooling as a co-author, co-signing commits using an AI tool, or using the assisted-by, co-developed or similar commit trailer is not allowed.

Be considerate of maintainer resources. Large AI generated PRs, commit messages, and issue reports are not allowed. Issues with excessive AI prose ("Why it matters" sections and lengthy contrived steps to reproduce) may be ignored or rejected.

For AI generated changes be the first to verify and review them. Reviewers may ask questions about your AI-assisted code, and if you cannot explain why a change was made, the PR will be closed.

Before opening a PR, run the UI with your change against a real Rancher instance and check the pages it touches. It shows you understand the product and the area you're changing, gives reviewers confidence that edge cases have been considered, and gets your PR reviewed and merged sooner. See Getting Started in the internal documentation above for how to run the dashboard against a Rancher instance.

When responding to review comments we want to engage directly with you, not with generic AI responses. If you do not engage directly with reviewers, the PR will be closed.

License
=======
Copyright (c) 2014-2026 [SUSE](https://www.suse.com)

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

[http://www.apache.org/licenses/LICENSE-2.0](http://www.apache.org/licenses/LICENSE-2.0)

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
