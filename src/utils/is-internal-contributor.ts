import * as core from '@actions/core'
import type { getOctokit } from '@actions/github'

const INTERNAL_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR'])
const COLLABORATOR_ROLE_NAMES = new Set(['admin', 'maintain', 'write', 'triage'])

type Octokit = ReturnType<typeof getOctokit>

/**
 * Checks if an issue or pull request author is an org member, repository
 * owner, or collaborator.
 *
 * The webhook `author_association` is used first and skips extra API calls
 * when it already identifies an internal contributor. Collaborator checks use
 * `repo_octokit` (the workflow token), which has metadata read. Organization
 * membership uses `org_octokit` (`GH_PAT_READ_ORG` when set, otherwise the
 * `token` input, which may be a custom token with Members read).
 *
 * @param opts {@link IsInternalContributorOpts}
 */
export async function is_internal_contributor(opts: IsInternalContributorOpts): Promise<boolean> {
  const { author, owner, repo, issue_number, author_association, repo_octokit, org_octokit, using_pat } = opts

  if (is_internal_association(author_association)) {
    core.info(`@${author} has author_association \`${String(author_association)}\`.`)
    return true
  }

  // The payload already includes author_association on issues and pull requests.
  // Only fetch the issue when that field is missing.
  if (author_association === undefined) {
    const api_association = await read_author_association(repo_octokit, { author, owner, repo, issue_number })
    if (is_internal_association(api_association)) {
      core.info(`@${author} has author_association \`${String(api_association)}\` from the GitHub API.`)
      return true
    }
  }

  // Collaborator endpoints need metadata read, which the default GITHUB_TOKEN
  // always has. Check this before organization membership.
  if (await is_repo_collaborator(repo_octokit, { author, owner, repo })) {
    return true
  }

  if (await is_org_member(org_octokit, { author, owner, using_pat })) {
    return true
  }

  core.info(`@${author} is NOT an internal contributor.`)
  return false
}

interface IsInternalContributorOpts {
  /** Username of the user that created the issue or pull request. */
  author: string
  /** `author_association` from the webhook payload, if present. */
  author_association?: string
  /** Issue or pull request number from the webhook payload. */
  issue_number: number
  /** Octokit client for organization membership. Uses `GH_PAT_READ_ORG` when set. */
  org_octokit: Octokit
  /** Name of the repository owner or organization. */
  owner: string
  /** Name of the repository. */
  repo: string
  /** Octokit client for repository lookups. Always the workflow token. */
  repo_octokit: Octokit
  /** Whether `GH_PAT_READ_ORG` is configured. */
  using_pat: boolean
}

function is_internal_association(association: string | undefined): boolean {
  return association !== undefined && INTERNAL_ASSOCIATIONS.has(association)
}

function get_status(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number') {
    return err.status
  }
  return undefined
}

async function read_author_association(
  octokit: Octokit,
  opts: { author: string; issue_number: number; owner: string; repo: string }
): Promise<string | undefined> {
  const { author, issue_number, owner, repo } = opts
  core.info(`Checking author_association for @${author} via the GitHub API.`)

  try {
    const { data } = await octokit.rest.issues.get({
      owner,
      repo,
      issue_number
    })
    core.info(`API author_association for @${author}: ${String(data.author_association)}`)
    return data.author_association
  } catch (err) {
    const status = get_status(err)
    core.info(`Issue lookup returned status: ${String(status)}`)
    if (status === 401 || status === 403 || status === 404) {
      core.info('Issue lookup was not available. Continuing with organization membership.')
      return undefined
    }
    throw err
  }
}

async function is_org_member(
  octokit: Octokit,
  opts: { author: string; owner: string; using_pat: boolean }
): Promise<boolean> {
  const { author, owner, using_pat } = opts
  core.info(`Checking if @${author} is an org member of \`${owner}\`.`)

  try {
    await octokit.rest.orgs.checkMembershipForUser({
      org: owner,
      username: author
    })
    core.info(`@${author} IS a member of \`${owner}\`.`)
    return true
  } catch (err) {
    const status = get_status(err)
    core.info(`Org membership check returned status: ${String(status)}`)
    // 404: not a member, not an organization, or membership is not visible.
    // 302: the token is not recognized as an organization member.
    if (status === 404 || status === 302) {
      core.info(`@${author} is NOT a visible member of \`${owner}\`.`)
      return false
    }
    // A configured PAT that GitHub rejects must surface to the caller so
    // fail-on-error can fail the step.
    if (using_pat && status === 401) {
      throw err
    }
    if (status === 401 || status === 403) {
      // Default GITHUB_TOKEN cannot be granted Members read. A custom token
      // input with that permission can succeed. Do not warn on this path.
      core.info(
        `Organization membership check returned ${String(status)}. Private org members may be missed without a token that can read organization membership.`
      )
      return false
    }
    throw err
  }
}

async function is_repo_collaborator(
  octokit: Octokit,
  opts: { author: string; owner: string; repo: string }
): Promise<boolean> {
  const { author, owner, repo } = opts
  core.info(`Checking if @${author} is a collaborator in \`${owner}/${repo}\`.`)

  try {
    await octokit.rest.repos.checkCollaborator({
      owner,
      repo,
      username: author
    })
    core.info(`@${author} IS a collaborator in \`${owner}/${repo}\`.`)
    return true
  } catch (err) {
    const status = get_status(err)
    core.info(`Collaborator check returned status: ${String(status)}`)
    if (status === 404) {
      core.info(`@${author} is NOT a collaborator in \`${owner}/${repo}\`.`)
      return false
    }
    if (status !== 401 && status !== 403) {
      throw err
    }
    core.info('Collaborator check was not available. Falling back to repository permission and role_name.')
  }

  return await has_collaborator_role(octokit, { author, owner, repo })
}

async function has_collaborator_role(
  octokit: Octokit,
  opts: { author: string; owner: string; repo: string }
): Promise<boolean> {
  const { author, owner, repo } = opts

  try {
    const { data } = await octokit.rest.repos.getCollaboratorPermissionLevel({
      owner,
      repo,
      username: author
    })
    core.info(`Repository permission for @${author}: ${data.permission}; role_name: ${data.role_name}`)

    // `permission` maps triage to read and maintain to write, so role_name is
    // the reliable signal for those collaborator roles.
    if (COLLABORATOR_ROLE_NAMES.has(data.role_name) || data.permission === 'admin' || data.permission === 'write') {
      return true
    }

    if (data.role_name === 'read' || data.permission === 'read') {
      // On public repositories GitHub also returns read for non-collaborators.
      const repository = await octokit.rest.repos.get({ owner, repo })
      if (repository.data.private) {
        core.info(`@${author} has read access on a private repository.`)
        return true
      }
      return false
    }

    // Custom repository roles are collaborator grants.
    return data.role_name !== '' && data.role_name !== 'none'
  } catch (err) {
    const status = get_status(err)
    core.info(`Collaborator permission check returned status: ${String(status)}`)
    if (status === 401 || status === 403 || status === 404) {
      core.info('Repository permission lookup was not available. Relying on author_association.')
      return false
    }
    throw err
  }
}
