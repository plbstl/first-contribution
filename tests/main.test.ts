/**
 * Unit tests for the action's main functionality, src/main.ts
 *
 * These should be run as if the action was called from a workflow.
 * Specifically, the inputs listed in `action.yml` should be set as environment
 * variables following the pattern `INPUT_<INPUT_NAME>`.
 */

import * as core from '@actions/core'
import { beforeEach, describe, expect, it, vitest } from 'vitest'
import * as main from '~src/main.ts'
import {
  core_error_spy_mock,
  core_getBooleanInput_spy,
  core_getInput_spy_mock,
  core_setFailed_spy_mock,
  core_setOutput_spy_mock,
  core_warning_spy_mock,
  is_first_time_contributor_spy,
  is_internal_contributor_spy,
  is_supported_event_spy,
  not_a_collaborator,
  run_spy
} from './helpers.ts'
import {
  getOctokit_mock,
  github_context_mock,
  octokit_checkMembershipForUser,
  octokit_getCollaboratorPermissionLevel,
  octokit_issues_get_mock,
  octokit_listCommits_mock,
  octokit_listForRepo_mock,
  reset_github_context_mock
} from './setup.ts'

// Spy on (and mock) the GitHub Actions core library
vitest.spyOn(core, 'getInput').mockReturnValue('')

describe('action', () => {
  beforeEach(() => {
    reset_github_context_mock()
    vitest.stubEnv('GH_PAT_READ_ORG', '***')
  })

  it('exits action when the triggered event is NOT supported', async () => {
    await main.run()

    expect(is_supported_event_spy).toHaveReturnedWith(false)
    expect(getOctokit_mock).not.toHaveBeenCalled()
  })

  it('stops execution for org member when `skip-internal-contributors` is enabled', async () => {
    // Supported event
    github_context_mock.eventName = 'pull_request_target'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.pull_request = { number: 456, user: { login: 'ghosty' } }
    // skip-internal-contributors= true
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    octokit_issues_get_mock.mockResolvedValue({ data: { author_association: 'NONE' } })
    octokit_checkMembershipForUser.mockReturnValue({ status: 204 })

    await main.run()

    expect(is_internal_contributor_spy).toHaveBeenCalled()
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith({
      org: 'owner',
      username: 'ghosty'
    })
    expect(is_first_time_contributor_spy).not.toHaveBeenCalled()
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('skips internal contributors from payload author_association without a PAT', async () => {
    github_context_mock.eventName = 'pull_request_target'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.pull_request = {
      number: 456,
      user: { login: 'ghosty' },
      author_association: 'MEMBER'
    }
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    vitest.unstubAllEnvs()

    await main.run()

    expect(is_internal_contributor_spy).toHaveBeenCalled()
    expect(octokit_checkMembershipForUser).not.toHaveBeenCalled()
    expect(is_first_time_contributor_spy).not.toHaveBeenCalled()
    expect(getOctokit_mock).toHaveBeenCalledOnce()
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('continues execution for non-org-member when `skip-internal-contributors` is enabled', async () => {
    // Supported event
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.pull_request = { number: 789, user: { login: 'ghosty' } }
    // skip-internal-contributors= true
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    octokit_issues_get_mock.mockResolvedValue({ data: { author_association: 'NONE' } })
    octokit_checkMembershipForUser.mockImplementation(not_a_collaborator)
    octokit_getCollaboratorPermissionLevel.mockResolvedValue({ data: { permission: 'read' } })
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [{}, {}] })

    await main.run()

    expect(is_first_time_contributor_spy).toHaveBeenCalled()
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('continues execution for org member when `skip-internal-contributors` is disabled', async () => {
    // Supported event
    github_context_mock.eventName = 'pull_request_target'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.pull_request = { number: 456, user: { login: 'ghosty' } }
    // skip-internal-contributors= false
    core_getBooleanInput_spy.mockReturnValue(false)
    octokit_checkMembershipForUser.mockReturnValue({ status: 204 })
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [] })

    await main.run()

    expect(is_first_time_contributor_spy).toHaveBeenCalled()
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('exits action when the issue or pull request author is NOT a first-time contributor', async () => {
    // Supported event
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.issue = { number: 123, user: { login: 'ghosty' } }
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [{}, {}] })

    await main.run()

    expect(is_first_time_contributor_spy).toHaveResolvedWith(false)
    expect(run_spy).toHaveResolvedWith(false)
  })

  it("sets the correct action's outputs for issues", async () => {
    // Supported event
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'closed'
    github_context_mock.payload.issue = { number: 16, user: { login: 'issue-ghosty' } }
    // First-time contributor
    octokit_listForRepo_mock.mockResolvedValue({ data: [{ number: 16, created_at: '2025-01-01T12:00:00Z' }] })

    await main.run()

    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('comment-url', '')
    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('number', 16)
    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('type', 'issue')
    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('username', 'issue-ghosty')
    expect(run_spy).toHaveReturned()
  })

  it("sets the correct action's outputs for pull requests", async () => {
    // Supported event
    github_context_mock.eventName = 'pull_request_target'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.issue = undefined
    github_context_mock.payload.pull_request = { number: 19, user: { login: 'pr-ghosty' } }
    // First-time contributor
    octokit_listForRepo_mock.mockReturnValue({ data: [{ event: { state: 'opened' }, pull_request: [{}] }] })

    await main.run()

    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('comment-url', '')
    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('number', 19)
    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('type', 'pr')
    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('username', 'pr-ghosty')
    expect(run_spy).toHaveReturned()
  })

  it('checks internal contributors with the workflow token if GH_PAT_READ_ORG is not set', async () => {
    // Supported event
    github_context_mock.eventName = 'pull_request_target'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.pull_request = { number: 456, user: { login: 'ghosty' } }
    // remove PAT env
    vitest.unstubAllEnvs()
    // skip internal contributors
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    octokit_issues_get_mock.mockResolvedValue({ data: { author_association: 'FIRST_TIME_CONTRIBUTOR' } })
    octokit_checkMembershipForUser.mockImplementation(not_a_collaborator)
    octokit_getCollaboratorPermissionLevel.mockResolvedValue({ data: { permission: 'read' } })
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [{ pull_request: {} }] })

    await main.run()

    expect(is_internal_contributor_spy).toHaveBeenCalled()
    expect(getOctokit_mock).toHaveBeenCalledOnce()
    expect(octokit_issues_get_mock).toHaveBeenCalledExactlyOnceWith({
      owner: 'owner',
      repo: 'repo',
      issue_number: 456
    })
    expect(octokit_getCollaboratorPermissionLevel).toHaveBeenCalledExactlyOnceWith({
      owner: 'owner',
      repo: 'repo',
      username: 'ghosty'
    })
    expect(is_first_time_contributor_spy).toHaveBeenCalled()
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('uses GH_PAT_READ_ORG for internal-contributor lookups when it is set', async () => {
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.issue = { number: 123, user: { login: 'ghosty' } }
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    core_getInput_spy_mock.mockImplementation(name => (name === 'token' ? 'workflow-token' : ''))
    vitest.stubEnv('GH_PAT_READ_ORG', 'pat-token')
    octokit_issues_get_mock.mockResolvedValue({ data: { author_association: 'NONE' } })
    octokit_checkMembershipForUser.mockImplementation(not_a_collaborator)
    octokit_getCollaboratorPermissionLevel.mockResolvedValue({ data: { permission: 'none' } })
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [{}] })

    await main.run()

    expect(getOctokit_mock).toHaveBeenCalledWith('workflow-token')
    expect(getOctokit_mock).toHaveBeenCalledWith('pat-token')
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith({
      org: 'owner',
      username: 'ghosty'
    })
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('continues greeting when the internal-contributor permission check returns 403', async () => {
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.issue = {
      number: 123,
      user: { login: 'ghosty' },
      author_association: 'FIRST_TIME_CONTRIBUTOR'
    }
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    octokit_issues_get_mock.mockResolvedValue({ data: { author_association: 'FIRST_TIME_CONTRIBUTOR' } })
    octokit_checkMembershipForUser.mockImplementation(not_a_collaborator)
    octokit_getCollaboratorPermissionLevel.mockImplementation(() => {
      const err = new Error('Must have push access to view collaborator permission.') as Error & { status: number }
      err.status = 403
      throw err
    })
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [{}] })

    await main.run()

    expect(core_warning_spy_mock).toHaveBeenCalledWith(
      expect.stringContaining('Collaborator permission check returned 403'),
      expect.objectContaining({ title: 'first-contribution internal-contributor check incomplete' })
    )
    expect(is_first_time_contributor_spy).toHaveBeenCalled()
    expect(core_setFailed_spy_mock).not.toHaveBeenCalled()
    expect(run_spy).toHaveResolvedWith(false)
  })

  describe('when an error is thrown', () => {
    const error = new Error('Something went wrong!')

    beforeEach(() => {
      is_supported_event_spy.mockImplementation(() => {
        throw error
      })
    })

    it('fails the action when `fail-on-error` is enabled', async () => {
      core_getBooleanInput_spy.mockReturnValue(true)

      await main.run()

      expect(core_setFailed_spy_mock).toHaveBeenCalledExactlyOnceWith(error.message)
      expect(core_error_spy_mock).not.toHaveBeenCalled()
      expect(run_spy).toHaveResolvedWith(true)
    })

    it("doesn't fail the action when `fail-on-error` is disabled", async () => {
      core_getBooleanInput_spy.mockReturnValue(false)

      await main.run()

      expect(core_setFailed_spy_mock).not.toHaveBeenCalled()
      expect(core_error_spy_mock).toHaveBeenCalledExactlyOnceWith(error.message)
      expect(core_warning_spy_mock).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('fail-on-error is false'),
        expect.objectContaining({ title: 'first-contribution error swallowed' })
      )
      expect(run_spy).toHaveResolvedWith(true)
    })

    it('emits a warning annotation for swallowed authentication errors', async () => {
      core_getBooleanInput_spy.mockReturnValue(false)
      is_supported_event_spy.mockImplementation(() => {
        throw new Error('Bad credentials')
      })

      await main.run()

      expect(core_setFailed_spy_mock).not.toHaveBeenCalled()
      expect(core_warning_spy_mock).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('Bad credentials'),
        expect.objectContaining({ title: 'first-contribution error swallowed' })
      )
      expect(run_spy).toHaveResolvedWith(true)
    })

    it('logs an error when something (Error or not) is thrown', async () => {
      core_getBooleanInput_spy.mockReturnValue(false)
      is_supported_event_spy.mockImplementation(() => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error
        throw 234
      })

      await main.run()

      expect(core_error_spy_mock).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('234'))
      expect(core_warning_spy_mock).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('234'),
        expect.objectContaining({ title: 'first-contribution error swallowed' })
      )
      expect(run_spy).toHaveResolvedWith(true)
    })
  })
})
