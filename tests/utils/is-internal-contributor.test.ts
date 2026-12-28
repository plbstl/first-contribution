/**
 * Unit tests for the action's `is_internal_contributor` util.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { is_internal_contributor } from '~src/utils/index.ts'
import { core_warning_spy_mock, not_a_collaborator, octokit } from '~tests/helpers.ts'
import {
  octokit_checkCollaborator,
  octokit_checkMembershipForUser,
  octokit_getCollaboratorPermissionLevel,
  octokit_issues_get_mock,
  octokit_repos_get_mock
} from '~tests/setup.ts'

describe('is_internal_contributor()', () => {
  const default_opts = {
    author: 'ghosty',
    issue_number: 42,
    owner: 'owner',
    repo: 'repo',
    repo_octokit: octokit,
    org_octokit: octokit,
    using_pat: true
  }

  const membership_params = {
    org: default_opts.owner,
    username: default_opts.author
  }

  const collaborator_params = {
    owner: default_opts.owner,
    repo: default_opts.repo,
    username: default_opts.author
  }

  const issue_params = {
    owner: default_opts.owner,
    repo: default_opts.repo,
    issue_number: default_opts.issue_number
  }

  beforeEach(() => {
    octokit_issues_get_mock.mockResolvedValue({ data: { author_association: 'NONE' } })
    octokit_checkMembershipForUser.mockImplementation(not_a_collaborator)
    octokit_checkCollaborator.mockImplementation(not_a_collaborator)
    octokit_getCollaboratorPermissionLevel.mockResolvedValue({
      data: { permission: 'read', role_name: 'read' }
    })
    octokit_repos_get_mock.mockResolvedValue({ data: { private: false } })
  })

  it('treats OWNER, MEMBER, and COLLABORATOR payload associations as internal without API calls', async () => {
    for (const author_association of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
      const result = await is_internal_contributor({ ...default_opts, author_association })
      expect(result).toBe(true)
    }

    expect(octokit_issues_get_mock).not.toHaveBeenCalled()
    expect(octokit_checkMembershipForUser).not.toHaveBeenCalled()
    expect(octokit_checkCollaborator).not.toHaveBeenCalled()
    expect(octokit_getCollaboratorPermissionLevel).not.toHaveBeenCalled()
  })

  it('does not refetch the issue when the payload already has author_association', async () => {
    const result = await is_internal_contributor({
      ...default_opts,
      author_association: 'FIRST_TIME_CONTRIBUTOR'
    })

    expect(result).toBe(false)
    expect(octokit_issues_get_mock).not.toHaveBeenCalled()
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith(collaborator_params)
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith(membership_params)
  })

  it('fetches author_association only when the payload omits it', async () => {
    octokit_issues_get_mock.mockResolvedValue({ data: { author_association: 'MEMBER' } })

    const result = await is_internal_contributor(default_opts)

    expect(result).toBe(true)
    expect(octokit_issues_get_mock).toHaveBeenCalledExactlyOnceWith(issue_params)
    expect(octokit_checkMembershipForUser).not.toHaveBeenCalled()
  })

  it('author is internal contributor', async () => {
    octokit_checkMembershipForUser.mockResolvedValue({ status: 204 })

    const result = await is_internal_contributor({
      ...default_opts,
      author_association: 'CONTRIBUTOR'
    })

    expect(result).toBe(true)
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith(collaborator_params)
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith(membership_params)
  })

  it('author is NOT internal contributor', async () => {
    const result = await is_internal_contributor({
      ...default_opts,
      author_association: 'NONE'
    })

    expect(result).toBe(false)
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith(collaborator_params)
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith(membership_params)
  })

  it('treats any collaborator as internal when a PAT is configured', async () => {
    octokit_checkCollaborator.mockResolvedValue({ status: 204 })

    const result = await is_internal_contributor({
      ...default_opts,
      author_association: 'CONTRIBUTOR'
    })

    expect(result).toBe(true)
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith(collaborator_params)
  })

  it('uses role_name triage when the collaborator check is unavailable', async () => {
    octokit_checkCollaborator.mockImplementation(() => {
      const err = new Error('Must have push access') as Error & { status: number }
      err.status = 403
      throw err
    })
    octokit_getCollaboratorPermissionLevel.mockResolvedValue({
      data: { permission: 'read', role_name: 'triage' }
    })

    const result = await is_internal_contributor({
      ...default_opts,
      author_association: 'CONTRIBUTOR'
    })

    expect(result).toBe(true)
    expect(octokit_getCollaboratorPermissionLevel).toHaveBeenCalledExactlyOnceWith(collaborator_params)
  })

  it('treats read access on a private repository as a collaborator', async () => {
    octokit_checkCollaborator.mockImplementation(() => {
      const err = new Error('Must have push access') as Error & { status: number }
      err.status = 403
      throw err
    })
    octokit_repos_get_mock.mockResolvedValue({ data: { private: true } })

    const result = await is_internal_contributor({
      ...default_opts,
      author_association: 'CONTRIBUTOR'
    })

    expect(result).toBe(true)
    expect(octokit_repos_get_mock).toHaveBeenCalledExactlyOnceWith({
      owner: default_opts.owner,
      repo: default_opts.repo
    })
  })

  it('does not treat public read permission as internal', async () => {
    octokit_checkCollaborator.mockImplementation(() => {
      const err = new Error('Must have push access') as Error & { status: number }
      err.status = 403
      throw err
    })

    const result = await is_internal_contributor({
      ...default_opts,
      author_association: 'FIRST_TIME_CONTRIBUTOR'
    })

    expect(result).toBe(false)
  })

  it('detects collaborators through the collaborator endpoint without a PAT', async () => {
    octokit_checkCollaborator.mockResolvedValue({ status: 204 })

    const result = await is_internal_contributor({
      ...default_opts,
      using_pat: false,
      author_association: 'CONTRIBUTOR'
    })

    expect(result).toBe(true)
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith(collaborator_params)
    expect(octokit_checkMembershipForUser).not.toHaveBeenCalled()
    expect(core_warning_spy_mock).not.toHaveBeenCalled()
  })

  it('does not warn for an ordinary external contributor without a PAT', async () => {
    const result = await is_internal_contributor({
      ...default_opts,
      using_pat: false,
      author_association: 'FIRST_TIME_CONTRIBUTOR'
    })

    expect(result).toBe(false)
    expect(octokit_issues_get_mock).not.toHaveBeenCalled()
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith(collaborator_params)
    expect(core_warning_spy_mock).not.toHaveBeenCalled()
  })

  it('continues without warning when the workflow token cannot read organization members', async () => {
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Resource not accessible by integration') as Error & { status: number }
      err.status = 403
      throw err
    })

    const result = await is_internal_contributor({
      ...default_opts,
      using_pat: false,
      author_association: 'FIRST_TIME_CONTRIBUTOR'
    })

    expect(result).toBe(false)
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith(collaborator_params)
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith(membership_params)
    expect(core_warning_spy_mock).not.toHaveBeenCalled()
  })

  it('rethrows a rejected PAT so fail-on-error can fail the step', async () => {
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Bad credentials') as Error & { status: number }
      err.status = 401
      throw err
    })

    const result = is_internal_contributor({
      ...default_opts,
      author_association: 'NONE'
    })

    await expect(result).rejects.toThrow('Bad credentials')
  })

  it('treats a 302 org membership response as not a visible member', async () => {
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Found') as Error & { status: number }
      err.status = 302
      throw err
    })

    const result = await is_internal_contributor({
      ...default_opts,
      author_association: 'NONE'
    })

    expect(result).toBe(false)
    expect(core_warning_spy_mock).not.toHaveBeenCalled()
    expect(octokit_checkCollaborator).toHaveBeenCalledExactlyOnceWith(collaborator_params)
  })

  it('rethrows error if org check fails with a non-permission status', async () => {
    octokit_checkMembershipForUser.mockImplementation(() => {
      throw new Error('Boom')
    })

    const result = is_internal_contributor({
      ...default_opts,
      author_association: 'NONE'
    })

    await expect(result).rejects.toThrow('Boom')
  })

  it('rethrows error if collaborator check fails with a non-permission status', async () => {
    octokit_checkCollaborator.mockImplementation(() => {
      throw new Error('Something')
    })

    const result = is_internal_contributor({
      ...default_opts,
      author_association: 'NONE'
    })

    await expect(result).rejects.toThrow('Something')
  })
})
