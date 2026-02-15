import { describe, expect, test } from "bun:test"
import { CopilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotSessionTracker#getRootSessionID", () => {
  test("should return sessionID when session has no parent", async () => {
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => ({ id: "abc-123", parent_id: null }),
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)
    const root = await tracker.getRootSessionID("abc-123")

    expect(root).toBe("abc-123")
  })

  test("should traverse single parent link", async () => {
    let callCount = 0
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => {
          callCount++
          if (callCount === 1) {
            return { id: "child-456", parent_id: "parent-123" }
          } else {
            return { id: "parent-123", parent_id: null }
          }
        },
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)
    const root = await tracker.getRootSessionID("child-456")

    expect(root).toBe("parent-123")
    expect(callCount).toBe(2)
  })

  test("should traverse multi-level parent chain", async () => {
    let callCount = 0
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => {
          callCount++
          if (callCount === 1) {
            return { id: "level3", parent_id: "level2" }
          } else if (callCount === 2) {
            return { id: "level2", parent_id: "level1" }
          } else {
            return { id: "level1", parent_id: null }
          }
        },
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)
    const root = await tracker.getRootSessionID("level3")

    expect(root).toBe("level1")
    expect(callCount).toBe(3)
  })
})

describe("CopilotSessionTracker#getSessionInitiator", () => {
  test("should return 'user' on first call for session", async () => {
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => ({ id: "abc-123", parent_id: null }),
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)
    const result = await tracker.getSessionInitiator("abc-123")

    expect(result).toBe("user")
  })

  test("should return 'agent' on subsequent calls for same session tree", async () => {
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => ({ id: "abc-123", parent_id: null }),
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)

    // First call
    const first = await tracker.getSessionInitiator("abc-123")
    expect(first).toBe("user")

    // Second call
    const second = await tracker.getSessionInitiator("abc-123")
    expect(second).toBe("agent")
  })

  test("should return 'agent' for subagent after parent's first call", async () => {
    let callCount = 0
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => {
          callCount++
          if (callCount === 1) {
            // First call on parent
            return { id: "parent-123", parent_id: null }
          } else if (callCount === 2) {
            // Call on child
            return { id: "child-456", parent_id: "parent-123" }
          } else if (callCount === 3) {
            // Traversing to root from child
            return { id: "parent-123", parent_id: null }
          }
          return null
        },
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)

    // First call on parent
    const parentCall = await tracker.getSessionInitiator("parent-123")
    expect(parentCall).toBe("user")

    // Reset call count for child lookup
    callCount = 0

    // Call on child (should be "agent" because parent already had first call)
    const childCall = await tracker.getSessionInitiator("child-456")
    expect(childCall).toBe("agent")
  })
})

describe("CopilotSessionTracker#resetSession", () => {
  test("should clear tracking state for session tree", async () => {
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => ({ id: "abc-123", parent_id: null }),
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)

    // First call
    const first = await tracker.getSessionInitiator("abc-123")
    expect(first).toBe("user")

    // Reset
    await tracker.resetSession("abc-123")

    // Next call should be "user" again
    const afterReset = await tracker.getSessionInitiator("abc-123")
    expect(afterReset).toBe("user")
  })

  test("should reset tracking for entire session tree", async () => {
    let callCount = 0
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => {
          callCount++
          if (callCount === 1) {
            // First call on parent
            return { id: "parent-123", parent_id: null }
          } else if (callCount === 2) {
            // Call on child
            return { id: "child-456", parent_id: "parent-123" }
          } else if (callCount === 3) {
            // Traverse from child to parent
            return { id: "parent-123", parent_id: null }
          } else if (callCount === 4) {
            // Reset via parent
            return { id: "parent-123", parent_id: null }
          } else if (callCount === 5) {
            // After reset, call on parent again
            return { id: "parent-123", parent_id: null }
          } else if (callCount === 6) {
            // After reset, call on child
            return { id: "child-456", parent_id: "parent-123" }
          } else if (callCount === 7) {
            // Traverse from child to parent
            return { id: "parent-123", parent_id: null }
          }
          return null
        },
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)

    // First call on parent
    const parentFirst = await tracker.getSessionInitiator("parent-123")
    expect(parentFirst).toBe("user")

    // Call on child (should be "agent")
    const childFirst = await tracker.getSessionInitiator("child-456")
    expect(childFirst).toBe("agent")

    // Reset via parent
    await tracker.resetSession("parent-123")

    // Both parent and child should be reset
    const parentSecond = await tracker.getSessionInitiator("parent-123")
    expect(parentSecond).toBe("user")

    const childSecond = await tracker.getSessionInitiator("child-456")
    expect(childSecond).toBe("user")
  })
})

describe("CopilotSessionTracker - subagent detection", () => {
  test("should return 'agent' for subagent sessions after parent's first call", async () => {
    let callCount = 0
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => {
          callCount++
          if (callCount === 1) {
            // Parent session lookup
            return { id: "parent-session", parent_id: null }
          } else if (callCount === 2) {
            // Subagent session lookup
            return { id: "subagent-session", parent_id: "parent-session" }
          } else if (callCount === 3) {
            // Traverse from subagent to parent
            return { id: "parent-session", parent_id: null }
          }
          return null
        },
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)

    // First call on parent session
    const parentInitiator = await tracker.getSessionInitiator("parent-session")
    expect(parentInitiator).toBe("user")

    // Reset call count for subagent test
    callCount = 0

    // Call on subagent session - should be "agent" since parent already had first call
    const subagentInitiator = await tracker.getSessionInitiator("subagent-session")
    expect(subagentInitiator).toBe("agent")
  })

  test("should handle multiple levels of subagent sessions", async () => {
    let callCount = 0
    const mockDb = {
      session: {
        findFirst: async (args: { where: { id: string } }) => {
          callCount++
          if (callCount === 1) {
            // Root session
            return { id: "root-session", parent_id: null }
          } else if (callCount === 2) {
            // First subagent
            return { id: "subagent-1", parent_id: "root-session" }
          } else if (callCount === 3) {
            // Traverse to root
            return { id: "root-session", parent_id: null }
          } else if (callCount === 4) {
            // Second level subagent
            return { id: "subagent-2", parent_id: "subagent-1" }
          } else if (callCount === 5) {
            // Traverse subagent-2 to subagent-1
            return { id: "subagent-1", parent_id: "root-session" }
          } else if (callCount === 6) {
            // Traverse subagent-1 to root
            return { id: "root-session", parent_id: null }
          }
          return null
        },
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)

    // First call on root
    const rootInitiator = await tracker.getSessionInitiator("root-session")
    expect(rootInitiator).toBe("user")

    // Reset call count for subagent tests
    callCount = 0

    // Call on first subagent - should be "agent"
    const subagent1Initiator = await tracker.getSessionInitiator("subagent-1")
    expect(subagent1Initiator).toBe("agent")

    // Reset call count
    callCount = 0

    // Call on second subagent - should also be "agent"
    const subagent2Initiator = await tracker.getSessionInitiator("subagent-2")
    expect(subagent2Initiator).toBe("agent")
  })
})
