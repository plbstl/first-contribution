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
  core_summary_heading_spy,
  core_summary_write_spy,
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
  octokit_checkCollaborator,
  octokit_checkMembershipForUser,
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
    octokit_checkCollaborator.mockImplementation(not_a_collaborator)
    octokit_checkMembershipForUser.mockReturnValue({ status: 204 })

    await main.run()

    expect(is_internal_contributor_spy).toHaveBeenCalled()
    expect(octokit_issues_get_mock).toHaveBeenCalledExactlyOnceWith({
      owner: 'owner',
      repo: 'repo',
      issue_number: 456
    })
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith({
      owner: 'owner',
      repo: 'repo',
      username: 'ghosty'
    })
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
    expect(octokit_issues_get_mock).not.toHaveBeenCalled()
    expect(octokit_checkMembershipForUser).not.toHaveBeenCalled()
    expect(octokit_checkCollaborator).not.toHaveBeenCalled()
    expect(core_warning_spy_mock).not.toHaveBeenCalled()
    expect(is_first_time_contributor_spy).not.toHaveBeenCalled()
    expect(getOctokit_mock).toHaveBeenCalledOnce()
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('continues execution for non-org-member when `skip-internal-contributors` is enabled', async () => {
    // Supported event
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.issue = {
      number: 789,
      user: { login: 'ghosty' },
      author_association: 'FIRST_TIME_CONTRIBUTOR'
    }
    octokit_checkMembershipForUser.mockImplementation(not_a_collaborator)
    octokit_checkCollaborator.mockImplementation(not_a_collaborator)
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
    vitest.unstubAllEnvs()
    // skip internal contributors
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    github_context_mock.payload.pull_request = {
      number: 456,
      user: { login: 'ghosty' },
      author_association: 'FIRST_TIME_CONTRIBUTOR'
    }
    octokit_checkCollaborator.mockImplementation(not_a_collaborator)
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Resource not accessible by integration') as Error & { status: number }
      err.status = 403
      throw err
    })
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [{ pull_request: {} }] })

    await main.run()

    expect(is_internal_contributor_spy).toHaveBeenCalled()
    expect(getOctokit_mock).toHaveBeenCalledOnce()
    expect(octokit_issues_get_mock).not.toHaveBeenCalled()
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith({
      owner: 'owner',
      repo: 'repo',
      username: 'ghosty'
    })
    expect(core_warning_spy_mock).not.toHaveBeenCalled()
    expect(is_first_time_contributor_spy).toHaveBeenCalled()
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('uses GH_PAT_READ_ORG for internal-contributor lookups when it is set', async () => {
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'opened'
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    core_getInput_spy_mock.mockImplementation(name => (name === 'token' ? 'workflow-token' : ''))
    vitest.stubEnv('GH_PAT_READ_ORG', 'pat-token')
    github_context_mock.payload.issue = {
      number: 123,
      user: { login: 'ghosty' },
      author_association: 'NONE'
    }
    octokit_checkMembershipForUser.mockImplementation(not_a_collaborator)
    octokit_checkCollaborator.mockImplementation(not_a_collaborator)
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [{}] })

    await main.run()

    expect(getOctokit_mock).toHaveBeenCalledWith('workflow-token')
    expect(getOctokit_mock).toHaveBeenCalledWith('pat-token')
    expect(octokit_issues_get_mock).not.toHaveBeenCalled()
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith({
      org: 'owner',
      username: 'ghosty'
    })
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith({
      owner: 'owner',
      repo: 'repo',
      username: 'ghosty'
    })
    expect(run_spy).toHaveResolvedWith(false)
  })

  it('fails when GH_PAT_READ_ORG is rejected and fail-on-error is true', async () => {
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.issue = {
      number: 123,
      user: { login: 'ghosty' },
      author_association: 'NONE'
    }
    core_getBooleanInput_spy.mockImplementation(
      name => name === 'skip-internal-contributors' || name === 'fail-on-error'
    )
    octokit_checkCollaborator.mockImplementation(not_a_collaborator)
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Bad credentials') as Error & { status: number }
      err.status = 401
      throw err
    })

    await main.run()

    expect(core_setFailed_spy_mock).toHaveBeenCalledExactlyOnceWith('Bad credentials')
    expect(is_first_time_contributor_spy).not.toHaveBeenCalled()
    expect(run_spy).toHaveResolvedWith(true)
  })

  it('continues greeting and reports a rejected PAT when fail-on-error is false', async () => {
    github_context_mock.eventName = 'issues'
    github_context_mock.payload.action = 'opened'
    github_context_mock.payload.issue = {
      number: 123,
      user: { login: 'ghosty' },
      author_association: 'NONE'
    }
    core_getBooleanInput_spy.mockImplementation(name => name === 'skip-internal-contributors')
    octokit_checkCollaborator.mockImplementation(not_a_collaborator)
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Bad credentials') as Error & { status: number }
      err.status = 401
      throw err
    })
    octokit_listCommits_mock.mockResolvedValue({ data: [] })
    octokit_listForRepo_mock.mockReturnValue({ data: [{}] })

    await main.run()

    expect(core_setFailed_spy_mock).not.toHaveBeenCalled()
    expect(core_error_spy_mock).toHaveBeenCalledWith(expect.stringContaining('GH_PAT_READ_ORG was rejected'))
    expect(core_setOutput_spy_mock).toHaveBeenCalledWith('error', expect.stringContaining('Bad credentials'))
    expect(core_summary_heading_spy).toHaveBeenCalledWith('Internal-contributor check could not use GH_PAT_READ_ORG', 2)
    expect(core_summary_write_spy).toHaveBeenCalled()
    expect(core_warning_spy_mock).not.toHaveBeenCalled()
    expect(is_first_time_contributor_spy).toHaveBeenCalled()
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
      expect(core_setOutput_spy_mock).toHaveBeenCalledWith('error', error.message)
      expect(core_summary_write_spy).toHaveBeenCalled()
      expect(core_warning_spy_mock).not.toHaveBeenCalled()
      expect(run_spy).toHaveResolvedWith(true)
    })

    it('writes a job summary for swallowed authentication errors', async () => {
      core_getBooleanInput_spy.mockReturnValue(false)
      is_supported_event_spy.mockImplementation(() => {
        throw new Error('Bad credentials')
      })

      await main.run()

      expect(core_setFailed_spy_mock).not.toHaveBeenCalled()
      expect(core_error_spy_mock).toHaveBeenCalledExactlyOnceWith('Bad credentials')
      expect(core_setOutput_spy_mock).toHaveBeenCalledWith('error', 'Bad credentials')
      expect(core_summary_write_spy).toHaveBeenCalled()
      expect(core_warning_spy_mock).not.toHaveBeenCalled()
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
      expect(core_setOutput_spy_mock).toHaveBeenCalledWith('error', expect.stringContaining('234'))
      expect(core_summary_write_spy).toHaveBeenCalled()
      expect(core_warning_spy_mock).not.toHaveBeenCalled()
      expect(run_spy).toHaveResolvedWith(true)
    })
  })
})
