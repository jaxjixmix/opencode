export interface CopilotSessionTrackerDeps {
  db: {
    session: {
      findFirst: (args: { where: { id: string } }) => Promise<
        { id: string; parent_id: string | null } | null
      >
    }
  }
}

export class CopilotSessionTracker {
  #db: CopilotSessionTrackerDeps["db"]

  constructor(deps: CopilotSessionTrackerDeps) {
    this.#db = deps.db
  }

  async #getRootSessionID(sessionID: string): Promise<string> {
    const session = await this.#db.session.findFirst({
      where: { id: sessionID },
    })

    if (!session) {
      throw new Error(`Session not found: ${sessionID}`)
    }

    if (!session.parent_id) {
      return session.id
    }

    return this.#getRootSessionID(session.parent_id)
  }
}
