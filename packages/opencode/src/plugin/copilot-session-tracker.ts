import { Log } from "../util/log"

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
  #resetSessions = new Set<string>()
  #db: CopilotSessionTrackerDeps["db"]
  #log: Log.Logger

  constructor(deps: CopilotSessionTrackerDeps) {
    this.#db = deps.db
    this.#log = Log.create({ service: "copilot-session-tracker" })
  }

  async getRootSessionID(sessionID: string, depth = 0): Promise<string> {
    this.#log.debug("Fetching session from database", {
      sessionID,
      depth,
    })

    const session = await this.#db.session.findFirst({
      where: { id: sessionID },
    })

    if (!session) {
      this.#log.error("Session not found in database", {
        sessionID,
        depth,
      })
      throw new Error(`Session not found: ${sessionID}`)
    }

    this.#log.debug("Session fetched successfully", {
      sessionID: session.id,
      parentID: session.parent_id,
      depth,
    })

    if (!session.parent_id) {
      this.#log.debug("Reached root session", {
        rootID: session.id,
        originalSessionID: sessionID,
        totalDepth: depth,
      })
      return session.id
    }

    this.#log.debug("Traversing to parent session", {
      currentID: session.id,
      parentID: session.parent_id,
      depth,
    })

    return this.getRootSessionID(session.parent_id, depth + 1)
  }

  async getSessionInitiator(sessionID: string): Promise<"user" | "agent"> {
    this.#log.debug("Getting session initiator", {
      sessionID,
    })

    const rootID = await this.getRootSessionID(sessionID)

    this.#log.debug("Root session ID resolved", {
      sessionID,
      rootID,
    })

    // Check if this session was reset
    if (this.#resetSessions.has(sessionID)) {
      this.#log.debug("Returning user initiator (session was reset)", {
        sessionID,
        rootID,
        initiator: "user",
      })
      return "user"
    }

    if (this.#firstCallComplete.has(rootID)) {
      this.#log.debug("Returning agent initiator (first call already completed)", {
        sessionID,
        rootID,
        initiator: "agent",
      })
      return "agent"
    }

    this.#log.debug("Marking first call for root session", {
      sessionID,
      rootID,
      initiator: "user",
    })

    this.#firstCallComplete.add(rootID)
    return "user"
  }

  async resetSession(sessionID: string): Promise<void> {
    this.#log.debug("Resetting session", {
      sessionID,
    })

    const rootID = await this.getRootSessionID(sessionID)

    this.#log.info("Session reset complete", {
      sessionID,
      rootID,
      wasTracking: this.#firstCallComplete.has(rootID),
    })

    // Remove from first call tracking
    this.#firstCallComplete.delete(rootID)
    // Mark this specific session as reset
    this.#resetSessions.add(sessionID)
  }
}

// Singleton instance with lazy database injection
let globalDbInstance: CopilotSessionTrackerDeps["db"] | null = null
const singletonLog = Log.create({ service: "copilot-session-tracker" })

export function setGlobalDatabase(db: CopilotSessionTrackerDeps["db"]): void {
  singletonLog.info("Global database initialized for CopilotSessionTracker")
  globalDbInstance = db
}

export const copilotSessionTracker = new CopilotSessionTracker({
  db: {
    session: {
      findFirst: async (args) => {
        if (!globalDbInstance) {
          singletonLog.error("Database not initialized", {
            operation: "findFirst",
            sessionID: args.where.id,
          })
          throw new Error("Database not initialized. Call setGlobalDatabase first.")
        }
        return globalDbInstance.session.findFirst(args)
      },
    },
  },
})
