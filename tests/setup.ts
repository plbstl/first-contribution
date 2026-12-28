import type { getOctokit } from '@actions/github'
import { vitest } from 'vitest'

vitest.stubEnv('GH_PAT_READ_ORG', '***')

vitest.mock('@actions/github', () => {
  return {
    context: github_context_mock,
    getOctokit: getOctokit_mock
  }
})

type IssueOrPullRequestStub =
  | {
      number: number
      user: { login: string }
      [key: string]: unknown
    }
  | undefined

/** `'@actions/github'.context` */
export const github_context_mock = {
  eventName: 'eventName',
  repo: { owner: 'owner', repo: 'repo' },
  payload: {
    action: 'action',
    issue: undefined as IssueOrPullRequestStub,
    pull_request: undefined as IssueOrPullRequestStub
  }
}

export const reset_github_context_mock = (): void => {
  github_context_mock.eventName = 'eventName'
  github_context_mock.repo = { owner: 'owner', repo: 'repo' }
  github_context_mock.payload.action = 'action'
  github_context_mock.payload.issue = undefined
  github_context_mock.payload.pull_request = undefined
}

// Mock octokit client
export const octokit_addLabels_mock = vitest.fn()
export const octokit_checkCollaborator = vitest.fn()
export const octokit_checkMembershipForUser = vitest.fn()
export const octokit_createComment_mock = vitest.fn()
export const octokit_createReactionForIssue_mock = vitest.fn()
export const octokit_getCollaboratorPermissionLevel = vitest.fn()
export const octokit_issues_get_mock = vitest.fn()
export const octokit_listCommits_mock = vitest.fn()
export const octokit_listForRepo_mock = vitest.fn()
export const octokit_repos_get_mock = vitest.fn()

export const getOctokit_mock = vitest.fn(
  () =>
    ({
      rest: {
        orgs: {
          checkMembershipForUser: octokit_checkMembershipForUser
        },
        repos: {
          get: octokit_repos_get_mock,
          listCommits: octokit_listCommits_mock,
          checkCollaborator: octokit_checkCollaborator,
          getCollaboratorPermissionLevel: octokit_getCollaboratorPermissionLevel
        },
        issues: {
          addLabels: octokit_addLabels_mock,
          createComment: octokit_createComment_mock,
          get: octokit_issues_get_mock,
          listForRepo: octokit_listForRepo_mock
        },
        reactions: {
          createForIssue: octokit_createReactionForIssue_mock
        }
      }
    }) as unknown as ReturnType<typeof getOctokit>
)
