## Milestone guidance

- All issues must first be resolved in the `master` branch
- If backports are needed they can be made via the backport bot
  - github issue
    - `/backport <target milestone>` e.g `/backport v2.12.2`
  - pull requests
    - `/backport <target milestone> <target branch>` e.g. `/backport v2.12.2 release-2.12`
    - All backported pull requests must link to a backported issue


## Creating a branch

### To resolve an issue
- Checkout the branch matching the milestone of the issue `git checkout ${targetMilestoneBranch}`. Replace `${targetMilestoneBranch}` with the target milestone of the issue. For example
  - `master` for the latest unreleased minor version
  - `release-X` for release minor versions
    - `release-2.14`
    - `release-2.13`
    - `release-2.12`
- Ensure you have the latest of that branch `git pull --rebase`
- Checkout the branch to commit the changes to `git checkout -b issue-${issueNumber}-${description}`. Replace `${issueNumber}` with the issue number and `${description}` with one or two lowercase, hyphenated words saying what the change does, e.g. `issue-1234-node-drivers`.



## Creating a commit

- Follow the [Chris Beams](http://chris.beams.io/posts/git-commit/) 'seven rules of a great Git commit message'  for commit messages.

## Creating a Pull Request

- Pull requests must come from forks
- Description should always reference the issue that the PR resolves e.g. `Fixes #1234`. If no issue is needed, add the `QA/None` label to the PR instead and remove the bare `Fixes #`.
- Pull Requests that update code in `shell/` should update existing or add new unit tests to cover the change in functionality
- Pull Request descriptions should use the github template (`.github/pull_request_template.md`) and be concise
  - Fill in every section, or remove a heading the Summary already covers. Don't leave a heading empty.
  - Only tick a checklist item when it's true (e.g. don't tick "The PR template has been filled out" with empty sections)
- Before opening a PR, validate the change against a real Rancher instance (`API=<Rancher_Backend_URL> yarn dev`) and check pages it changes, including edge cases (empty lists, errors, a user without permissions). Passing unit tests isn't enough
- A Pull Request will only be merged once
  - The pull request checklist has been completed
  - ALL CI gates have passed
  - At least one rancher/dashboard team member reviews and approves the PR

## Creating Code

### Comments

- Comments should only accompany a code change if the reason for the change is not clear and obvious. Exception: public API
  - New props, composables, and exported functions and types used by extensions or other components get a JSDoc block: what it does, each parameter, and `@returns`
  - Put JSDoc above type properties, not as trailing comments, so IntelliSense shows it
  - Mark a deprecated type with `@deprecated` and what to use instead
- Comments should be short and concise.
- A `TODO`, a skipped test (`it.skip`, `describe.skip`) or a temporary workaround links the GitHub issue that tracks it. No bare `TODO`s
  - A workaround for a bug elsewhere links that bug or its release note

### CSS

- never use `:deep`