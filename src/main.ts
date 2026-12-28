import * as core from '@actions/core'
import * as github from '@actions/github'
import {
  add_labels,
  add_reactions,
  create_comment,
  get_action_inputs,
  get_fc_event,
  is_first_time_contributor,
  is_internal_contributor,
  is_supported_event,
  type IssueOrPull,
  was_the_first_contribution
} from './utils/index.ts'

type ErrorOccurred = boolean

/**
 * The main function for the action.
 * @returns {Promise<ErrorOccurred>} Resolves when the action is complete.
 */
export async function run(): Promise<ErrorOccurred> {
  try {
    core.info('Retrieving webhook payload')
    const payload = github.context.payload
    const payload_action = payload.action
    core.info('Retrieved webhook payload')

    // check if event is supported
    core.info('Checking if triggered event is supported')
    const supported_event = is_supported_event(github.context.eventName, payload_action)
    if (!supported_event) {
      core.info(`\`${github.context.eventName}.${String(payload_action)}\` event is NOT supported. Exiting..`)
      return false
    }
    core.info(`Supported event: \`${github.context.eventName}.${payload_action}\``)

    // create octokit client
    core.info('Retrieving `token` input')
    const token = core.getInput('token', { required: true })
    core.info('`token` input retrieved')
    core.info('Creating octokit client')
    const octokit = github.getOctokit(token)
    core.info('Octokit client created')

    // helper variables
    const fc_event = get_fc_event(payload_action, payload)
    const interaction = fc_event.name === 'issue' ? 'issue' : 'pull request'
    const issue_or_pull_request = (payload.issue ?? payload.pull_request) as IssueOrPull
    const author = issue_or_pull_request.user.login
    const owner = github.context.repo.owner
    const repo = github.context.repo.repo
    const is_pull_request = !!payload.pull_request

    // skip internal contributors
    const should_skip = core.getBooleanInput('skip-internal-contributors')
    if (should_skip) {
      const pat_token = process.env['GH_PAT_READ_ORG']
      // Existing workflows may still pass GH_PAT_READ_ORG. Prefer it when set
      // so private org membership checks keep working. Otherwise use the
      // workflow token from the `token` input.
      const lookup_octokit = pat_token ? github.getOctokit(pat_token) : octokit
      if (pat_token) {
        core.info('Using `GH_PAT_READ_ORG` for the internal-contributor check.')
      } else {
        core.info(
          '`GH_PAT_READ_ORG` is not set. Checking internal contributors with `author_association` and the workflow token.'
        )
      }

      const is_internal = await is_internal_contributor(lookup_octokit, {
        author,
        owner,
        repo,
        issue_number: issue_or_pull_request.number,
        ...(issue_or_pull_request.author_association !== undefined
          ? { author_association: issue_or_pull_request.author_association }
          : {})
      })
      if (is_internal) {
        core.info(`@${author} is an internal contributor. Exiting..`)
        return false
      }
      core.info(`@${author} is NOT an internal contributor.`)
    }

    // check if author is first-timer
    core.info(`Checking if ${interaction} is a first-time contribution from its author`)
    let is_relevant_first_timer = false
    if (payload_action === 'opened') {
      core.info('Event is "opened". Checking for first-time contributor.')
      is_relevant_first_timer = await is_first_time_contributor(octokit, {
        owner,
        repo,
        author,
        is_pull_request
      })
    } else {
      core.info('Event is "closed". Checking if this was their first contribution.')
      is_relevant_first_timer = await was_the_first_contribution(octokit, {
        owner,
        repo,
        creator: author,
        is_pull_request,
        issue_or_pull_request
      })
    }

    if (!is_relevant_first_timer) {
      core.info(`\`${author}\` does not meet the criteria for being a first timer. Exiting..`)
      return false
    }
    core.info('Author meets the criteria for this event.')

    // retrieve inputs
    core.info('Retrieving relevant message and labels inputs')
    const action_inputs = get_action_inputs(fc_event)
    core.info('Message and labels inputs retrieved')

    // add reactions
    core.info(`Attempting to react with: ${action_inputs.reactions.toString()}`)
    await add_reactions(octokit, payload_action, {
      owner,
      repo,
      issue_number: issue_or_pull_request.number,
      reactions: action_inputs.reactions
    })

    // create comment
    core.info('Attempting to create comment on GitHub')
    const comment_url = await create_comment(octokit, {
      owner,
      repo,
      body: action_inputs.msg,
      issue_number: issue_or_pull_request.number,
      author
    })
    core.info(comment_url ? `Comment created: ${comment_url}` : 'No comment was added')

    // add labels
    core.info(`Attempting to add labels to ${interaction}`)
    const did_add_labels = await add_labels(octokit, payload_action, {
      owner,
      repo,
      labels: action_inputs.labels,
      issue_number: issue_or_pull_request.number
    })
    core.info(did_add_labels ? `Labels added` : 'No label was added')

    core.setOutput('comment-url', comment_url)
    core.setOutput('number', issue_or_pull_request.number)
    core.setOutput('type', fc_event.name)
    core.setOutput('username', author)

    return false
  } catch (error) {
    const fail_on_error = core.getBooleanInput('fail-on-error')
    const message = error instanceof Error ? error.message : `Unknown error: ${JSON.stringify(error)}`

    if (fail_on_error) {
      core.setFailed(message)
    } else {
      // Keep the step successful so greeting failures do not fail the workflow,
      // but surface the swallowed error on the run as a warning annotation.
      core.error(message)
      core.warning(
        `first-contribution did not complete. The workflow continued because fail-on-error is false. Set fail-on-error to true if this step should fail. Error: ${message}`,
        { title: 'first-contribution error swallowed' }
      )
    }
    return true
  }
}

// too lazy to also show end part of the message. and add tests
// function truncateStringAtWord(str: string, limit = 200) {
//   const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })
//   let lastWordBreak = -1

//   for (const word of segmenter.segment(str)) {
//     if (word.isWordLike) continue
//     if (word.index >= limit) break
//     lastWordBreak = word.index
//   }

//   return str.slice(0, lastWordBreak) + '...'
// }
