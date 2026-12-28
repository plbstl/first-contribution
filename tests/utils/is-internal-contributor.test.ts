/**
 * Unit tests for the action's `is_internal_contributor` util.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { is_internal_contributor } from '~src/utils/index.ts'
import { core_warning_spy_mock, not_a_collaborator, octokit } from '~tests/helpers.ts'
import {
  octokit_checkMembershipForUser,
  octokit_getCollaboratorPermissionLevel,
  octokit_issues_get_mock
} from '~tests/setup.ts'

describe('is_internal_contributor()', () => {
  const default_opts = {
    author: 'ghosty',
    issue_number: 42,
    owner: 'owner',
    repo: 'repo'
  }

  const membership_params = {
    org: default_opts.owner,
    username: default_opts.author
  }

  const permission_params = {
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
    octokit_getCollaboratorPermissionLevel.mockResolvedValue({ data: { permission: 'read' } })
  })

  it('treats OWNER, MEMBER, and COLLABORATOR payload associations as internal', async () => {
    for (const author_association of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
      const result = await is_internal_contributor(octokit, { ...default_opts, author_association })
      expect(result).toBe(true)
    }

    expect(octokit_issues_get_mock).not.toHaveBeenCalled()
    expect(octokit_checkMembershipForUser).not.toHaveBeenCalled()
    expect(octokit_getCollaboratorPermissionLevel).not.toHaveBeenCalled()
  })

  it('does not treat CONTRIBUTOR payload association as internal by itself', async () => {
    const result = await is_internal_contributor(octokit, {
      ...default_opts,
      author_association: 'CONTRIBUTOR'
    })

    expect(result).toBe(false)
    expect(octokit_issues_get_mock).toHaveBeenCalledExactlyOnceWith(issue_params)
  })

  it('uses the API author_association when the payload is not internal', async () => {
    octokit_issues_get_mock.mockResolvedValue({ data: { author_association: 'MEMBER' } })

    const result = await is_internal_contributor(octokit, {
      ...default_opts,
      author_association: 'CONTRIBUTOR'
    })

    expect(result).toBe(true)
    expect(octokit_issues_get_mock).toHaveBeenCalledExactlyOnceWith(issue_params)
    expect(octokit_checkMembershipForUser).not.toHaveBeenCalled()
  })

  it('author is internal contributor', async () => {
    octokit_checkMembershipForUser.mockResolvedValue({ status: 204 })

    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(true)
    expect(octokit_issues_get_mock).toHaveBeenCalledExactlyOnceWith(issue_params)
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith(membership_params)
    expect(octokit_getCollaboratorPermissionLevel).not.toHaveBeenCalled()
  })

  it('author is NOT internal contributor', async () => {
    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(false)
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith(membership_params)
    expect(octokit_getCollaboratorPermissionLevel).toHaveBeenCalledExactlyOnceWith(permission_params)
  })

  it('author is NOT org member but HAS write permission', async () => {
    octokit_getCollaboratorPermissionLevel.mockResolvedValue({ data: { permission: 'write' } })

    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(true)
    expect(octokit_getCollaboratorPermissionLevel).toHaveBeenCalledExactlyOnceWith(permission_params)
  })

  it('does not treat read permission as internal', async () => {
    octokit_getCollaboratorPermissionLevel.mockResolvedValue({ data: { permission: 'read' } })

    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(false)
  })

  it('continues and warns when the issue lookup returns 403', async () => {
    octokit_issues_get_mock.mockImplementation(() => {
      const err = new Error('Resource not accessible by integration') as Error & { status: number }
      err.status = 403
      throw err
    })

    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(false)
    expect(core_warning_spy_mock).toHaveBeenCalledWith(
      expect.stringContaining('Issue lookup returned 403'),
      expect.objectContaining({ title: 'first-contribution internal-contributor check incomplete' })
    )
    expect(octokit_checkMembershipForUser).toHaveBeenCalledExactlyOnceWith(membership_params)
  })

  it('continues and warns when the org membership check returns 403', async () => {
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Forbidden') as Error & { status: number }
      err.status = 403
      throw err
    })

    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(false)
    expect(core_warning_spy_mock).toHaveBeenCalledWith(
      expect.stringContaining('Organization membership check returned 403'),
      expect.objectContaining({ title: 'first-contribution internal-contributor check incomplete' })
    )
    expect(octokit_getCollaboratorPermissionLevel).toHaveBeenCalledExactlyOnceWith(permission_params)
  })

  it('continues and warns when the collaborator permission check returns 403', async () => {
    octokit_getCollaboratorPermissionLevel.mockImplementation(() => {
      const err = new Error('Must have push access to view collaborator permission.') as Error & { status: number }
      err.status = 403
      throw err
    })

    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(false)
    expect(core_warning_spy_mock).toHaveBeenCalledWith(
      expect.stringContaining('Collaborator permission check returned 403'),
      expect.objectContaining({ title: 'first-contribution internal-contributor check incomplete' })
    )
  })

  it('continues and warns when the org membership check returns 401', async () => {
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Bad credentials') as Error & { status: number }
      err.status = 401
      throw err
    })

    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(false)
    expect(core_warning_spy_mock).toHaveBeenCalledWith(
      expect.stringContaining('Organization membership check returned 401'),
      expect.objectContaining({ title: 'first-contribution internal-contributor check incomplete' })
    )
  })

  it('treats a 302 org membership response as not a visible member', async () => {
    octokit_checkMembershipForUser.mockImplementation(() => {
      const err = new Error('Found') as Error & { status: number }
      err.status = 302
      throw err
    })

    const result = await is_internal_contributor(octokit, default_opts)

    expect(result).toBe(false)
    expect(core_warning_spy_mock).not.toHaveBeenCalled()
    expect(octokit_getCollaboratorPermissionLevel).toHaveBeenCalledExactlyOnceWith(permission_params)
  })

  it('rethrows error if org check fails with a non-permission status', async () => {
    octokit_checkMembershipForUser.mockImplementation(() => {
      throw new Error('Boom')
    })

    const result = is_internal_contributor(octokit, default_opts)

    await expect(result).rejects.toThrow('Boom')
  })

  it('rethrows error if permission check fails with a non-permission status', async () => {
    octokit_getCollaboratorPermissionLevel.mockImplementation(() => {
      throw new Error('Something')
    })

    const result = is_internal_contributor(octokit, default_opts)

    await expect(result).rejects.toThrow('Something')
  })
})
