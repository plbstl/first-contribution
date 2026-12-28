# First Contribution

[![GitHub Release](https://img.shields.io/github/v/release/plbstl/first-contribution)](https://github.com/marketplace/actions/first-contribution)
[![CI](https://github.com/plbstl/first-contribution/actions/workflows/ci.yml/badge.svg)](https://github.com/plbstl/first-contribution/actions/workflows/ci.yml)
[![CodeQL](https://github.com/plbstl/first-contribution/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/plbstl/first-contribution/actions/workflows/github-code-scanning/codeql)
[![Tests](./assets/tests-badge.svg)](./assets/tests-report.md)
[![Coverage](./assets/coverage-badge.svg)](./assets/coverage-report.md)
[![jscpd](./assets/jscpd-badge.svg)](./assets/jscpd-report.md)
[![License](https://img.shields.io/github/license/plbstl/first-contribution)](./LICENSE)
[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2Fplbstl%2Ffirst-contribution.svg?type=shield&issueType=license)](https://app.fossa.com/projects/git%2Bgithub.com%2Fplbstl%2Ffirst-contribution?ref=badge_shield&issueType=license)
[![FOSSA Security](https://app.fossa.com/api/projects/git%2Bgithub.com%2Fplbstl%2Ffirst-contribution.svg?type=shield&issueType=security)](https://app.fossa.com/projects/git%2Bgithub.com%2Fplbstl%2Ffirst-contribution?ref=badge_shield&issueType=security)

Automatically welcome first-time contributors on issues and pull requests.

## Quick start

Create `.github/workflows/welcome.yml` and paste:

```yaml
name: Welcome first-time contributor

on:
  issues:
    types: opened
  pull_request_target:
    types: opened

jobs:
  welcome:
    runs-on: ubuntu-latest
    permissions:
      issues: write # Only needed when adding comments and labels on issues
      pull-requests: write # Only needed when adding comments and labels on PRs
    steps:
      - uses: plbstl/first-contribution@e656984b005c62932a092cade5663634f185b705 # v4.4.0
        with:
          issue-opened-msg: |
            Hey @{fc-author} 👋

            Thanks for opening your first issue. Welcome!
          pr-opened-msg: |
            Hey @{fc-author} 🎉

            Thanks for your first pull request. We appreciate it.
```

That's all you need.

> [!NOTE]
>
> GitHub's
> [default policy](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target#default-policy-for-pull_request_target)
> may block `pull_request_target` in some public repositories unless an Actions policy allows it. See
> [Security](#security).

<p align="center">
<img src="./assets/issue-opened.jpg" width="650" alt="Example reply for when a first-timer opens an issue"/>
</p>

## What it does

- Welcomes first-time issue authors and PR authors
- Lets you customize messages for open, merge, and close events
- Adds labels and emoji reactions
- Detects real first-time contributors (also checks commit history)
- Lets you skip internal contributors (org members and collaborators)

> [!TIP]
>
> Check the action logs when troubleshooting.

## Configuration

### Inputs

| Input                        | Description                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `token`                      | GitHub token for API access. [Default: github.token]                                                         |
| `issue-opened-msg`           | Message for a first-time issue                                                                               |
| `pr-opened-msg`              | Message for a first-time PR                                                                                  |
| `issue-completed-msg`        | Message when a first-time issue is closed as completed                                                       |
| `issue-not-planned-msg`      | Message when a first-time issue is closed as not planned                                                     |
| `pr-merged-msg`              | Message when a first-time PR is merged                                                                       |
| `pr-closed-msg`              | Message when a first-time PR is closed (not merged)                                                          |
| `labels`                     | Labels to add (comma separated)                                                                              |
| `issue-labels`               | Labels for issues (overrides labels)                                                                         |
| `pr-labels`                  | Labels for PRs (overrides labels)                                                                            |
| `reactions`                  | Reactions to add (comma separated)                                                                           |
| `issue-reactions`            | Reactions for issues (overrides reactions)                                                                   |
| `pr-reactions`               | Reactions for PRs (overrides reactions)                                                                      |
| `contribution-mode`          | `once` to greet only on a user's absolute first interaction. [Default: greet on first issue and first PR]    |
| `fail-on-error`              | Fail the workflow if an error occurs. [Default: false] See [Fail on error](#fail-on-error)                   |
| `skip-internal-contributors` | Skip org members and repository collaborators. See [Skip internal contributors](#skip-internal-contributors) |

> [!NOTE]
>
> `labels` and `reactions` are only applied when a contribution is **opened**.

### Messages

- `{fc-author}` is replaced with the contributor's username.
- To reuse a message, set it to another input's name: `pr-opened-msg: issue-opened-msg`.

### Outputs

| Output        | Description                                                                 |
| ------------- | --------------------------------------------------------------------------- |
| `type`        | `issue` or `pr`                                                             |
| `number`      | Issue or PR number                                                          |
| `username`    | Contributor's username                                                      |
| `comment-url` | URL of the published comment                                                |
| `error`       | Error message when the action did not complete and `fail-on-error` is false |

## Examples

### Reactions

```yaml
- uses: plbstl/first-contribution@e656984b005c62932a092cade5663634f185b705 # v4.4.0
  with:
    issue-reactions: eyes
    pr-reactions: +1, rocket
```

### Greet only once

```yaml
- uses: plbstl/first-contribution@e656984b005c62932a092cade5663634f185b705 # v4.4.0
  with:
    contribution-mode: once
    issue-opened-msg: >
      Welcome @{fc-author}! Thanks for your first contribution ❤️
    pr-opened-msg: issue-opened-msg
```

### After merge (all-contributors)

```yaml
name: Add new contributor

on:
  pull_request_target:
    types: closed

jobs:
  add-contributor:
    if: github.event.pull_request.merged == true
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write
    steps:
      - uses: plbstl/first-contribution@e656984b005c62932a092cade5663634f185b705 # v4.4.0
        with:
          pr-merged-msg: >
            @all-contributors please add @{fc-author} for ${{ join(github.event.pull_request.labels.*.name, ', ') }}
```

### Advanced configuration

```yaml
name: First contribution flow

on:
  issues:
    types: [opened, closed]
  pull_request_target:
    types: [opened, closed]

jobs:
  process:
    runs-on: ubuntu-latest
    permissions:
      issues: write
      pull-requests: write
    steps:
      - uses: plbstl/first-contribution@e656984b005c62932a092cade5663634f185b705 # v4.4.0
        with:
          skip-internal-contributors: true
          issue-labels: first-issue, needs-triage
          pr-labels: first-pr, needs-review
          issue-reactions: eyes
          pr-reactions: +1

          # Reuse message text by referencing another input field
          pr-opened-msg: issue-opened-msg

          issue-opened-msg: |
            Hey @{fc-author}!

            Looks like this is your first issue/pull request in this repository.
            Thanks for contributing.

          pr-merged-msg: |
            @{fc-author}

            Your first PR was merged. Thank you!
```

### Fail on error

`fail-on-error` defaults to `false`. Greeting first-time contributors is usually best-effort, so a failed comment,
label, or API call does not fail the workflow.

The trade-off is that a green check does not mean the action succeeded. `core.error()` already records the failure in
the step log. When an error is swallowed, the action also writes a job summary on the workflow run page and sets the
`error` output so later steps can check it. Set `fail-on-error` to `true` if a greeting failure should fail the step. If
`GH_PAT_READ_ORG` is configured and GitHub rejects it, `fail-on-error: true` still fails the step.

### Skip internal contributors

Internal contributors are organization members, repository owners, and repository collaborators.

Set `skip-internal-contributors` to `true`. No personal access token is required:

```yaml
steps:
  - uses: plbstl/first-contribution@e656984b005c62932a092cade5663634f185b705 # v4.4.0
    with:
      skip-internal-contributors: true
      # other options...
```

The action first uses the event payload `author_association`. When that field is already present, it does not fetch the
issue or pull request again. Organization membership is then checked with the workflow token, or with `GH_PAT_READ_ORG`
when that variable is set. The workflow token needs permission to read the issue or pull request only when
`author_association` is missing. A typical welcome workflow that grants `issues: write` and `pull-requests: write` can
do that lookup.

`GET /repos/{owner}/{repo}/collaborators/{username}` requires push access. A welcome workflow that only grants issue and
pull-request write usually cannot call it, so the no-PAT path relies on `author_association` for collaborators and does
not warn on every ordinary external contributor.

If `GH_PAT_READ_ORG` is set, existing workflows keep working. That token is used for organization membership. Repository
lookups, including the collaborator check, use the workflow token so a `read:org`-only PAT does not have to read a
private repository. The collaborator check still treats any collaborator as internal. If that endpoint is unavailable,
the action falls back to repository permission and `role_name`, which keeps triage and maintain roles visible.
`permission` maps triage to `read` and maintain to `write`.

A token that can read organization membership is still useful when members keep their membership private: the webhook
payload and the default workflow token may report those users as `CONTRIBUTOR` rather than `MEMBER`.

If a configured `GH_PAT_READ_ORG` is rejected and `fail-on-error` is `true`, the step fails. With the default
`fail-on-error: false`, the action reports the rejected token in the job summary and `error` output, then continues
without skipping the contributor.

## Security

The examples use `pull_request_target` so the action can comment on and label PRs from forks. That trigger runs with
write access, so this action never checks out or runs PR code. It only reads the event payload and calls the GitHub API.

Why not `pull_request`? On fork PRs its `GITHUB_TOKEN` is read-only, so comments and labels fail. `workflow_run` can
work around that, but it needs two workflows and careful validation. This action doesn't support it yet.

If GitHub blocks `pull_request_target`, check **Settings > Actions > Policies**, or ask your organization or enterprise
admin if they manage the repository.

> [!WARNING]
>
> Never check out PR code in a `pull_request_target` workflow. This is unsafe:
>
> ```yaml
> - uses: actions/checkout@commit-sha # vX.X.X
>   with:
>     ref: ${{ github.event.pull_request.head.sha }}
> ```
