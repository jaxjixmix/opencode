import { describe, expect, test } from "bun:test"
import { CopilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotSessionTracker#getRootSessionID", () => {
  test("should return sessionID when session has no parent", async () => {
    const mockDb = {
      session: {
        findFirst: async () => ({ id: "abc-123", parent_id: null }),
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)
    const root = await tracker["getRootSessionID"]("abc-123")

    expect(root).toBe("abc-123")
  })

  test("should traverse single parent link", async () => {
    let callCount = 0
    const mockDb = {
      session: {
        findFirst: async () => {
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
    const root = await tracker["getRootSessionID"]("child-456")

    expect(root).toBe("parent-123")
    expect(callCount).toBe(2)
  })

  test("should traverse multi-level parent chain", async () => {
    let callCount = 0
    const mockDb = {
      session: {
        findFirst: async () => {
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
    const root = await tracker["getRootSessionID"]("level3")

    expect(root).toBe("level1")
    expect(callCount).toBe(3)
  })
})

describe("CopilotSessionTracker#getSessionInitiator", () => {
  test("should return 'user' on first call for session", async () => {
    const mockDb = {
      session: {
        findFirst: async () => ({ id: "abc-123", parent_id: null }),
      },
    }

    const tracker = new CopilotSessionTracker({ db: mockDb } as any)
    const result = await tracker.getSessionInitiator("abc-123")

    expect(result).toBe("user")
  })

  test("should return 'agent' on subsequent calls for same session tree", async () => {
    const mockDb = {
      session: {
        findFirst: async () => ({ id: "abc-123", parent_id: null }),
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
        findFirst: async () => {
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
