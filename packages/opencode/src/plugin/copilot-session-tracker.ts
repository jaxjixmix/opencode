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
  #firstCallComplete = new Set<string>()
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

  async getSessionInitiator(sessionID: string): Promise<"user" | "agent"> {
    const rootID = await this.#getRootSessionID(sessionID)

    if (this.#firstCallComplete.has(rootID)) {
      return "agent"
    }

    this.#firstCallComplete.add(rootID)
    return "user"
  }

  async resetSession(sessionID: string): Promise<void> {
    const rootID = await this.#getRootSessionID(sessionID)
    this.#firstCallComplete.delete(rootID)
  }
}

// Singleton instance with lazy database injection
let globalDbInstance: CopilotSessionTrackerDeps["db"] | null = null

export function setGlobalDatabase(db: CopilotSessionTrackerDeps["db"]): void {
  globalDbInstance = db
}

export const copilotSessionTracker = new CopilotSessionTracker({
  db: {
    session: {
      findFirst: async (args) => {
        if (!globalDbInstance) {
          throw new Error("Database not initialized. Call setGlobalDatabase first.")
        }
        return globalDbInstance.session.findFirst(args)
      },
    },
  },
})
