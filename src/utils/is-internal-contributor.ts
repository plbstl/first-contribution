import * as core from '@actions/core'
import type { getOctokit } from '@actions/github'

const INTERNAL_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR'])
const WRITE_PERMISSIONS = new Set(['admin', 'maintain', 'write'])

/**
 * Checks if an issue or pull request author is an org member, repository
 * owner, or collaborator.
 *
 * Uses the event payload `author_association` first, then GitHub API lookups.
 * Permission errors (401/403) are treated as an incomplete check: the function
 * warns and returns `false` so the greeting can continue.
 *
 * @param octokit A GitHub Octokit client.
 * @param opts {@link IsInternalContributorOpts}
 */
export async function is_internal_contributor(
  octokit: ReturnType<typeof getOctokit>,
  opts: IsInternalContributorOpts
): Promise<boolean> {
  const { author, owner, repo, issue_number, author_association } = opts

  if (is_internal_association(author_association)) {
    core.info(`@${author} has author_association \`${String(author_association)}\`.`)
    return true
  }

  const api_association = await read_author_association(octokit, { author, owner, repo, issue_number })
  if (is_internal_association(api_association)) {
    core.info(`@${author} has author_association \`${String(api_association)}\` from the GitHub API.`)
    return true
  }

  if (await is_org_member(octokit, { author, owner })) {
    return true
  }

  if (await has_write_permission(octokit, { author, owner, repo })) {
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
  /** Name of the repository owner or organization. */
  owner: string
  /** Name of the repository. */
  repo: string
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

function warn_incomplete_check(author: string, detail: string): void {
  core.warning(
    `Could not complete the internal-contributor check for @${author}. Continuing without skipping this contributor. ${detail}`,
    { title: 'first-contribution internal-contributor check incomplete' }
  )
}

async function read_author_association(
  octokit: ReturnType<typeof getOctokit>,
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
      warn_incomplete_check(
        author,
        `Issue lookup returned ${String(status)}. Falling back to organization membership and repository permission checks.`
      )
      return undefined
    }
    throw err
  }
}

async function is_org_member(
  octokit: ReturnType<typeof getOctokit>,
  opts: { author: string; owner: string }
): Promise<boolean> {
  const { author, owner } = opts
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
    // 404: not a member, or membership is not visible to this token.
    // 302: the token is not recognized as an organization member.
    if (status === 404 || status === 302) {
      core.info(`@${author} is NOT a visible member of \`${owner}\`.`)
      return false
    }
    if (status === 401 || status === 403) {
      warn_incomplete_check(
        author,
        `Organization membership check returned ${String(status)}. Private org members may be missed without a token that can read organization membership.`
      )
      return false
    }
    throw err
  }
}

async function has_write_permission(
  octokit: ReturnType<typeof getOctokit>,
  opts: { author: string; owner: string; repo: string }
): Promise<boolean> {
  const { author, owner, repo } = opts
  core.info(`Checking repository permission for @${author} in \`${owner}/${repo}\`.`)

  try {
    const { data } = await octokit.rest.repos.getCollaboratorPermissionLevel({
      owner,
      repo,
      username: author
    })
    core.info(`Repository permission for @${author}: ${data.permission}`)
    // `read` is not treated as internal: on public repositories GitHub also
    // returns `read` for users who are not collaborators.
    return WRITE_PERMISSIONS.has(data.permission)
  } catch (err) {
    const status = get_status(err)
    core.info(`Collaborator permission check returned status: ${String(status)}`)
    if (status === 404) {
      return false
    }
    if (status === 401 || status === 403) {
      warn_incomplete_check(
        author,
        `Collaborator permission check returned ${String(status)}. The workflow token needs push access for this lookup; author_association was used as the fallback.`
      )
      return false
    }
    throw err
  }
}
