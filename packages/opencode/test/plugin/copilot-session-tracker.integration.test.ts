import { describe, test, expect } from "bun:test"
import { setGlobalDatabase, copilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotSessionTracker - integration", () => {
  test("should use real session API to find root session", async () => {
    const mockSessionAPI = {
      session: {
        findFirst: async () => ({ id: "abc-123", parent_id: null }),
      },
    }

    setGlobalDatabase(mockSessionAPI as any)

    const result = await copilotSessionTracker.getSessionInitiator("abc-123")

    expect(result).toBe("user")
    // @ts-ignore - accessing private method for testing
    expect(mockSessionAPI.session.findFirst).toHaveBeenCalledWith({
      where: { id: "abc-123" },
    })
  })

  test("should throw error when database not initialized", async () => {
    // Reset global instance to null
    setGlobalDatabase(null as any)

    await expect(copilotSessionTracker.getSessionInitiator("test-id")).rejects.toThrow(
      "Database not initialized. Call setGlobalDatabase first.",
    )
  })

  test("should track first call across multiple invocations", async () => {
    const mockSessionAPI = {
      session: {
        findFirst: async () => ({ id: "session-1", parent_id: null }),
      },
    }

    setGlobalDatabase(mockSessionAPI as any)

    // First call should be "user"
    const first = await copilotSessionTracker.getSessionInitiator("session-1")
    expect(first).toBe("user")

    // Second call should be "agent"
    const second = await copilotSessionTracker.getSessionInitiator("session-1")
    expect(second).toBe("agent")
  })

  test("should traverse parent chain via real API", async () => {
    let callCount = 0
    const mockSessionAPI = {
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

    setGlobalDatabase(mockSessionAPI as any)

    const result = await copilotSessionTracker.getSessionInitiator("child-456")

    expect(result).toBe("user")
    expect(callCount).toBe(2)
  })
})
