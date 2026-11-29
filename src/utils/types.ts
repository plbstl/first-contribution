export interface IssueOrPull {
  number: number
  user: { login: string }
  pull_request: Record<string, unknown> | undefined
  created_at: string
}
