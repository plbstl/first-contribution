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
      - uses: plbstl/first-contribution@83d01791d731da2511177cd1d0e8834ee87678ab # v4.3.4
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

| Input                        | Description                                                                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `token`                      | GitHub token for API access. [Default: github.token]                                                                                               |
| `issue-opened-msg`           | Message for a first-time issue                                                                                                                     |
| `pr-opened-msg`              | Message for a first-time PR                                                                                                                        |
| `issue-completed-msg`        | Message when a first-time issue is closed as completed                                                                                             |
| `issue-not-planned-msg`      | Message when a first-time issue is closed as not planned                                                                                           |
| `pr-merged-msg`              | Message when a first-time PR is merged                                                                                                             |
| `pr-closed-msg`              | Message when a first-time PR is closed (not merged)                                                                                                |
| `labels`                     | Labels to add (comma separated)                                                                                                                    |
| `issue-labels`               | Labels for issues (overrides labels)                                                                                                               |
| `pr-labels`                  | Labels for PRs (overrides labels)                                                                                                                  |
| `reactions`                  | Reactions to add (comma separated)                                                                                                                 |
| `issue-reactions`            | Reactions for issues (overrides reactions)                                                                                                         |
| `pr-reactions`               | Reactions for PRs (overrides reactions)                                                                                                            |
| `contribution-mode`          | `once` to greet only on a user's absolute first interaction. [Default: greet on first issue and first PR]                                          |
| `fail-on-error`              | Fail the workflow if an error occurs. [Default: false]                                                                                             |
| `skip-internal-contributors` | Skip org members and repository collaborators. Needs `GH_PAT_READ_ORG` env variable. See [Skip internal contributors](#skip-internal-contributors) |

> [!NOTE]
>
> `labels` and `reactions` are only applied when a contribution is **opened**.

### Messages

- `{fc-author}` is replaced with the contributor's username.
- To reuse a message, set it to another input's name: `pr-opened-msg: issue-opened-msg`.

### Outputs

| Output        | Description                  |
| ------------- | ---------------------------- |
| `type`        | `issue` or `pr`              |
| `number`      | Issue or PR number           |
| `username`    | Contributor's username       |
| `comment-url` | URL of the published comment |

## Examples

### Reactions

```yaml
- uses: plbstl/first-contribution@83d01791d731da2511177cd1d0e8834ee87678ab # v4.3.4
  with:
    issue-reactions: eyes
    pr-reactions: +1, rocket
```

### Greet only once

```yaml
- uses: plbstl/first-contribution@83d01791d731da2511177cd1d0e8834ee87678ab # v4.3.4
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
      - uses: plbstl/first-contribution@83d01791d731da2511177cd1d0e8834ee87678ab # v4.3.4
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
      - uses: plbstl/first-contribution@83d01791d731da2511177cd1d0e8834ee87678ab # v4.3.4
        env:
          GH_PAT_READ_ORG: ${{ secrets.GH_PAT_READ_ORG }} # https://github.com/settings/tokens/new?scopes=read:org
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

### Skip internal contributors

Internal contributors are organization members and repository collaborators.

Set `skip-internal-contributors` to `true` and pass a `GH_PAT_READ_ORG` env variable:

```yaml
steps:
  - uses: plbstl/first-contribution@83d01791d731da2511177cd1d0e8834ee87678ab # v4.3.4
    env:
      GH_PAT_READ_ORG: ${{ secrets.GH_PAT_READ_ORG }}
    with:
      skip-internal-contributors: true
      # other options...
```

Create the token at <https://github.com/settings/tokens/new?scopes=read:org>. It only needs the `read:org` scope.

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
