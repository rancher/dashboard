# Extension Compatibility Test — Overview

> &#x26a0;&#xfe0f; Documentation in this directory is intended for internal use only. Any information contained here is unsupported.

This document describes the **overall process** of the Extension Compatibility Test: what it
proves, how a run is assembled end-to-end, how results are reported to Slack, and how to
operate it. For the exact per-test-case mapping see the
[PDF ↔ Spec Correlation](./extension-test-correlation.md).

- **Workflow:** [`.github/workflows/extension-compatibility-test.yml`](../../../.github/workflows/extension-compatibility-test.yml)
- **Spec:** [`cypress/e2e/tests/pages/extensions/extension-compatibility.spec.ts`](../../../cypress/e2e/tests/pages/extensions/extension-compatibility.spec.ts)
- **k3s launcher:** [`scripts/e2e-extension-k3s-start.sh`](../../../scripts/e2e-extension-k3s-start.sh)
- **Test extension:** `rancher/elemental-ui` @ `compatibility-tests-version` (developer-loaded)

## Purpose

The test answers one question: **does a single extension build keep working across the
Rancher versions we support?**

The key property is that it exercises the **stock dashboard UI shipped with each Rancher
version** — the workflow never overrides the shipped UI. The same externally-built extension
is dynamically loaded ("developer load") into 2.12 to 2.16, the supported lines on the old Shell
format (2.10 and 2.11 are end of life and no longer tested),
and, from 2.17, into every live release line in `branches-metadata.json` (see
[Release-line rows](#release-line-rows-217-and-later)). A Cypress spec drives every extension
point (actions, tabs, panels, cards, table hooks/columns, and the Shell API).

Version-to-version differences are expressed with `skip_*` flags per matrix row (some
extension points only exist from a given version) rather than by forking the spec — see the
[correlation doc](./extension-test-correlation.md) for the "Since" column.

## Versions under test

| version_label | Rancher image tag | k3s (`KUBE_VERSION`) | Helm channel / registry |
|---|---|---|---|
| `2.12` | `v2.12-head` | `v1.33.12+k3s1` | release-2.12 / `stgregistry.suse.com` |
| `2.13` | `v2.13-head` | `v1.34.8+k3s1` | release-2.13 / `stgregistry.suse.com` |
| `2.14` | `v2.14-head` | `v1.35.5+k3s1` | release-2.14 / Docker Hub |
| `2.15` | `v2.15-head` | `v1.36.2+k3s1` | release-2.15 / Docker Hub |
| `2.16` | `v2.16-head` | `v1.36.2+k3s1` | release-2.16 / Docker Hub |

These rows are written by hand in the `test-matrix` job: up to and including 2.16 the old Shell
format is still published, so they stay. Lines from **2.17** on, where the release-line Shell
versioning starts, are not: see [Release-line rows](#release-line-rows-217-and-later).

Each row runs on its own runner with its own k3s, so the rows are independent. The matrix is
`fail-fast: false` with `max-parallel: 3` (to bound concurrent multi-GB image pulls).

### Release-line rows (2.17 and later)

The `prepare-matrix` job runs
[`extension-compat-matrix.sh`](../../../.github/workflows/scripts/extension-compat-matrix.sh)
over the checkout's `branches-metadata.json`. Every `master` or `release-X.Y` entry that is not
`eol: true` and whose line is 2.17 or later becomes a row of the `test-release-lines` job, which
runs the same steps as `test-matrix` (shared through a YAML anchor). `master`'s line comes from
its `milestone.version`; mid branch cut, while it still names the line just cut, only the release
branch's row is kept. A line joins the test when its entry is added and leaves when it is marked
`eol`. Patch-branch entries (`release-2.17.1`, `release-2.7.patch1`) never make a row: Rancher's
images and charts are per line.

Every value of a row is derived from its line, so a branch cut adds no block:

| Row value | Derived | Override in `extension-compat` |
|---|---|---|
| Rancher image tag | `head` on `master`, `vX.Y-head` on `release-X.Y` | `rancher-image.tag` (e.g. a commit-pinned image). `head` on a release line fails: that's master's image |
| Registry | none (Docker Hub) | `rancher-image.registry`, e.g. `stgregistry.suse.com`. Not derivable: it depends on where an image was published |
| Rancher chart channel | `https://charts.optimus.rancher.io/server-charts/release-X.Y` | `helm.repo-url` |
| k3s | the newest k3s minor channel ([update.k3s.io](https://update.k3s.io/v1-release/channels)) whose latest release the Rancher chart's `kubeVersion` allows | `kube.version`, e.g. `v1.37.4+k3s1`. Fails if the chart doesn't allow it |
| `skip` flags | the defaults in `extension-compat-matrix.sh` (`DEFAULT_SKIP`) | `skip.<flag>`, per flag, as a line ages |

The `extension-compat` block exists only where a line is unusual, and holds only the fields it
overrides, e.g.:

```json
"extension-compat": {
  "rancher-image": { "registry": "stgregistry.suse.com" },
  "skip": { "row-name-assert": true }
}
```

The k3s is the one the line's **stock** Rancher image can run. It is not `e2e.kube.version`, which
is the k3s our own e2e runs the branch's Dashboard on, with the UI overridden. `prepare-matrix`
reads the chart's `kubeVersion` from the channel's `index.yaml` (a plain HTTP fetch, no cluster)
and prints each row's k3s and where it came from. Because it's derived, a new k3s patch release
changes the environment with no commit: Slack shows the k3s each release line ran on, so a row that
goes red the morning a new k3s ships is easy to spot. To hold a line on a known-good k3s while it's
looked into, pin `kube.version`.

Every problem is an error naming the branch, the run is reported as failed, and Slack lists the
reasons. How much it stops depends on what went wrong:

- **One line can't be resolved: only that line is dropped**, and the other release lines still run.
  That's when:
  - the line's chart index can't be fetched. **Expect this on `master` straight after a branch
    cut**: master moves to the next line, whose chart channel (`release-2.18`, say) Rancher may not
    have published yet. Set `master`'s `helm.repo-url` to the previous line's channel until it
    exists, then remove the override
  - the chart's `kubeVersion` can't be read, or no k3s channel fits it
  - a pinned `kube.version` is outside the chart's `kubeVersion`
  - the k3s channel list can't be fetched (drops only the lines that don't pin `kube.version`)
- **An override is malformed: no release line runs**, since it's a mistake in the repo to fix
  first. That's an unknown field or skip flag, a value of the wrong type, a `kube.version` that
  isn't `vX.Y.Z+k3sN`, `head` as a release line's tag, or a `master` `milestone.version` that
  doesn't give a line.

`prepare-matrix` keeps the lines it resolved in its `matrix` output, lists the problems in
`errors` and the dropped lines in `dropped`, then fails, so the run is red. `test-release-lines`
still runs the lines in `matrix`.

An `extension-compat` block on a patch-branch entry is ignored with a warning: put the override on
the line's `release-X.Y` entry.

## How a run is assembled

Each matrix job (`Rancher <version_label>`) runs the following pipeline. The extension is
built **once per job** against a locally-published shell and served to a stock Rancher.

```
Checkout + Node (.nvmrc) + yarn install
        │
        ▼
Verdaccio (local npm registry) ──► Publish @rancher/shell + components + creators @ 99.99.99
        │
        ▼
Clone test extension (elemental-ui) ──► yarn add @rancher/shell@99.99.99 ──► build-pkg
        │                                (backward-compat patch: guard addTableHook etc.)
        ▼
Start extension server (serve-pkgs on :8080)  ── the developer-load catalog
        │
        ▼
Start Rancher: external k3s (KUBE_VERSION) ──► Helm install rancher (image tag per row)
        │        scripts/e2e-extension-k3s-start.sh — served via Traefik ingress over TLS
        ▼
Bootstrap Rancher (admin login w/ retry, server-url, eula, first-login)
        │
        ▼
Wait for cluster API schemas  ──►  Wait for UI login + active local cluster
        │
        ▼
Run Cypress spec (extension-compatibility.spec.ts) with per-version `--expose skip_*` flags
        │
        ▼
Upload videos (always) + screenshots (on failure) + cluster diagnostics (on failure)
```

Notable details:

- **Verdaccio + shell `99.99.99`.** The workflow publishes the repo's `shell/`,
  `rancher-components` and `creators` packages to a local Verdaccio registry under a sentinel
  version `99.99.99`, then builds the extension against that. This tests the extension against
  the shell in *this* checkout.
- **Developer load, not a catalog.** The built extension is served by `serve-pkgs` on
  `EXTENSION_SERVER_PORT` (8080) and loaded dynamically; nothing is baked into the Rancher
  image.
- **Stock UI.** [`e2e-extension-k3s-start.sh`](../../../scripts/e2e-extension-k3s-start.sh)
  installs Rancher via **Helm on an external k3s** (a `KUBE_VERSION` compatible with each
  Rancher version) and **never** overrides the shipped dashboard.
- **Backward-compat patching.** Before building, the extension source is patched to guard APIs
  that don't exist on older Rancher (e.g. `addTableHook`), so one extension build loads on all
  versions.

## Triggers & inputs

Defined in the workflow's `on:` block:

- **Schedule:** weekday cron (`17 6 * * 1-5`, 06:17 UTC Mon–Fri).
- **Manual (`workflow_dispatch`)** with inputs:

| Input | Default | Effect |
|---|---|---|
| `rancher_version` | `""` (all) | Test a single row only, e.g. `v2.14-head`. Empty = full matrix. `head` is `master`'s release-line row. |
| `extension_repo` | `rancher/elemental-ui.git` | Override the test extension repo. |
| `extension_branch` | `compatibility-tests-version` | Override the extension branch/tag. |

When `rancher_version` is set, non-matching rows short-circuit at the first step ("Skip
non-matching versions"), and the Slack notification is intentionally skipped (single-version
runs are for debugging).

## Results & artifacts

- **Per-job status** is visible in the Actions run; a red row means that version failed.
- **Artifacts:** `cypress-videos-<label>` (always) and `cypress-screenshots-<label>`
  (on failure), plus in-log cluster diagnostics (pods, events, Rancher logs) on failure.
- **Slack:** after the matrix, the `notify-slack` job posts a per-version status message to
  Slack (see [Slack notifications](#slack-notifications) below).

## Slack notifications

After the matrix finishes, the `notify-slack` job collapses the per-version outcomes into a
status message and posts it to Slack, so the daily result is visible without opening the Actions
tab. The hand-written rows, which retire as their lines reach end of life, and the release-line
rows, which will eventually be the only ones, are on separate lines. Each release line shows the
k3s it ran on, since that's derived and can change between runs:

```
✅ Extension Compatibility Test — passed (Run #92, 2026-08-07)
Hard-coded rows (2.12–2.16, retiring): 2.12 ✅  |  2.13 ✅  |  2.14 ✅  |  2.15 ✅  |  2.16 ✅
Release lines (2.17+): 2.17 ✅ (k3s v1.37.4+k3s1)
Commit a1b2c3d (extension-test)
https://github.com/<owner>/dashboard/actions/runs/<run_id>
https://github.com/<owner>/dashboard/commit/<sha>
```

When `prepare-matrix` dropped a line, that line shows `not run ❌` next to the ones that ran,
followed by the errors. When a problem stopped every release line (a malformed override), the
release lines show just `not run ❌`:

```
❌ Extension Compatibility Test — failed (Run #93, 2027-01-04)
Hard-coded rows (2.12–2.16, retiring): 2.12 ✅  |  …  |  2.16 ✅
Release lines (2.17+): 2.17 ✅ (k3s v1.37.4+k3s1)  |  2.18 not run ❌
Release line matrix failure:
• master: could not fetch the Rancher chart index https://charts.optimus.rancher.io/server-charts/release-2.18/index.yaml (curl: (22) The requested URL returned error: 404). If the line's chart channel isn't published yet, set extension-compat.helm.repo-url in branches-metadata.json
…
```

If any version fails its cell shows `❌` and the header flips to `❌ … failed`. The `Commit`
line is `github.sha` — the ref tip the run built and tested from (the branch on
schedule/dispatch, `master` once merged). The same result and commit link are also written to
the run's **job summary** and log.

| Cell | Job conclusion |
|---|---|
| `✅` | `success` |
| `❌` | `failure` |
| `⏭️` | `skipped` |
| `🚫` | `cancelled` |
| `⚪` | unknown / job not found |

**How it works.** `notify-slack` declares `needs: [prepare-matrix, test-matrix, test-release-lines]`
and `if: always()`, so it fires even when some rows fail (`always()` overrides the default "skip
if a dependency failed"). It uses no artifacts: each matrix job is named `Rancher <version_label>`,
and the job reads each one's `conclusion` from the GitHub API (`listJobsForWorkflowRun`, which is
why it declares `permissions: actions: read`), then builds the message. The release-line
cells and their k3s come from `prepare-matrix`'s `matrix` output. If `prepare-matrix` failed, the
run is reported as failed, the dropped lines come from its `dropped` output and the reasons from
its `errors` output.

**Delivery — Workflow Builder trigger.** The target is a Slack
[Workflow Builder](https://slack.com/help/articles/17542172840595-Create-a-workflow-that-starts-with-a-webhook-in-Slack)
**webhook trigger** (URL `https://hooks.slack.com/triggers/…`), *not* a classic incoming
webhook (`…/services/…`). The trigger defines a single data variable, `text`, and expects
`Content-Type: application/json`, so the payload is just `{ "text": "…the table…" }`, sent with
`curl` (the trigger URL is the only credential — no bot token). The Slack workflow then inserts
`text` into its "Send a message" step. (This is why the `slackapi/slack-github-action` used
elsewhere in the repo is *not* used here — it targets classic webhooks with a different
payload.)

**Configuration.**

| Kind | Name | Purpose |
|---|---|---|
| Secret | `SLACK_WEBHOOK_EXTENSION_COMPAT` | The Workflow Builder trigger URL. If unset, the send step logs a notice and exits `0`. |
| Variable | `DISABLE_EXTENSION_COMPAT_TEST` | `true` disables the **whole workflow**. |
| Variable | `DISABLE_EXTENSION_COMPAT_SLACK` | `true` disables **only** the notification. |

The notification posts only on **full runs** (schedule, or dispatch with empty
`rancher_version`), when neither disable variable is `true`, and when the repo owner is
`rancher`.

**Setting up the Slack side (reference).** Create a Slack Workflow that starts from a webhook;
add a data variable `text` (string); add a "Send a message" step that inserts `text`; copy the
**Web request URL** into the `SLACK_WEBHOOK_EXTENSION_COMPAT` secret. The Slack dialog shows an
example body of `{ "text": "Example text" }` and content type `application/json`.

**Testing the Slack side** independently of a full ~30-minute matrix run:

```bash
TEXT="✅ Extension Compatibility Test — passed (Run #0, test)
Hard-coded rows (2.12–2.16, retiring): 2.12 ✅  |  2.13 ✅  |  2.14 ✅  |  2.15 ✅  |  2.16 ✅
Release lines (2.17+): 2.17 ✅ (k3s v1.37.4+k3s1)
(test message)"
jq -n --arg text "$TEXT" '{ text: $text }' \
  | curl -sS -X POST -H 'Content-Type: application/json' --data @- \
      "https://hooks.slack.com/triggers/…"   # the trigger URL
```

A successful post returns `{"ok":true}` (HTTP 200). To change the table, edit the
`notify-slack` → *Build status table* step (`actions/github-script`) in the workflow — keep the
payload a flat `{ "text": … }`, since the trigger only knows the variables defined on it.

## Failure & retry behaviour

There is **no automatic retry**. `fail-fast: false` only means sibling versions keep running
when one fails — the failed row stays failed and is reported as `❌`. Re-run just the failed
rows from the Actions UI ("Re-run failed jobs") or:

```bash
gh run rerun <run_id> -R <owner>/dashboard --failed
```

A failure at a **setup** step (commonly *Start Rancher (Helm on k3s)*) is usually infra flake — a slow image pull tripping a
`kubectl … --timeout` — not a product or test regression. Distinguish it from a **Cypress**
failure (a real extension-point regression) by which step is red.

## Operating the test

| Task | How |
|---|---|
| Run the full matrix on demand | Actions → *Extension Compatibility Test (Cypress)* → **Run workflow** (leave `rancher_version` empty), or `gh workflow run extension-compatibility-test.yml --ref <branch>` |
| Debug a single version | Run workflow with `rancher_version` = e.g. `v2.14-head` (no Slack post) |
| Test an extension branch/PR | Set `extension_repo` / `extension_branch` inputs |
| Add a release line (2.17+) | Nothing beyond the branch cut's `branches-metadata.json` entry: the row is derived. If `master`'s next chart channel isn't published yet, override `master`'s `helm.repo-url` until it is ([Release-line rows](#release-line-rows-217-and-later)) |
| Pin a release line's k3s or change a skip flag | Add that field to the line's `extension-compat` block ([Release-line rows](#release-line-rows-217-and-later)) |
| Retire a release line (2.17+) | Set its `milestone.eol` to `true` |
| Disable the whole workflow | Repo variable `DISABLE_EXTENSION_COMPAT_TEST=true` |
| Disable only the Slack post | Repo variable `DISABLE_EXTENSION_COMPAT_SLACK=true` |
| Re-run failed versions | `gh run rerun <run_id> --failed` |

## Related documentation

- [PDF ↔ Spec Correlation](./extension-test-correlation.md) — every test case ↔ spec test, with the version each runs on.
