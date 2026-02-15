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
