import { describe, test, expect, mock } from "bun:test"
import { CopilotAuthPlugin } from "../../src/plugin/copilot"
import { copilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotAuthPlugin - experimental.session.reset hook", () => {
  test("should provide experimental.session.reset hook", async () => {
    const mockInput = {
      client: {
        session: {
          get: mock(() => Promise.resolve({ data: null })),
        },
      },
      directory: "/test/dir",
      serverUrl: new URL("http://localhost:3000"),
      project: {
        id: "test-project",
      } as any,
      worktree: "/test/worktree",
      $: {} as any,
    }

    const hooks = await CopilotAuthPlugin(mockInput)

    // Verify experimental.session.reset hook exists
    expect(hooks).toBeDefined()
    expect(hooks["experimental.session.reset"]).toBeDefined()
    expect(typeof hooks["experimental.session.reset"]).toBe("function")
  })

  test("should call tracker.resetSession when experimental.session.reset is invoked", async () => {
    const testSessionID = "session-to-reset-123"

    const mockInput = {
      client: {
        session: {
          get: mock(() => Promise.resolve({ data: null })),
        },
      },
      directory: "/test/dir",
      serverUrl: new URL("http://localhost:3000"),
      project: {
        id: "test-project",
      } as any,
      worktree: "/test/worktree",
      $: {} as any,
    }

    const hooks = await CopilotAuthPlugin(mockInput)
    const resetHook = hooks["experimental.session.reset"]

    if (!resetHook || typeof resetHook !== "function") {
      throw new Error("experimental.session.reset hook should be defined")
    }

    // Mock the tracker's resetSession method
    const originalResetSession = copilotSessionTracker.resetSession
    let resetSessionCalled = false
    let resetSessionArg: string | undefined

    copilotSessionTracker.resetSession = mock(async (sessionID: string) => {
      resetSessionCalled = true
      resetSessionArg = sessionID
      await originalResetSession.call(copilotSessionTracker, sessionID)
    })

    try {
      // Call the reset hook
      await resetHook({
        sessionID: testSessionID,
      })

      // Verify tracker.resetSession was called with correct session ID
      expect(resetSessionCalled).toBe(true)
      expect(resetSessionArg).toBe(testSessionID)
    } finally {
      // Restore original method
      copilotSessionTracker.resetSession = originalResetSession
    }
  })

  test("should handle errors from tracker gracefully", async () => {
    const mockInput = {
      client: {
        session: {
          get: mock(() => Promise.resolve({ data: null })),
        },
      },
      directory: "/test/dir",
      serverUrl: new URL("http://localhost:3000"),
      project: {
        id: "test-project",
      } as any,
      worktree: "/test/worktree",
      $: {} as any,
    }

    const hooks = await CopilotAuthPlugin(mockInput)
    const resetHook = hooks["experimental.session.reset"]

    if (!resetHook || typeof resetHook !== "function") {
      throw new Error("experimental.session.reset hook should be defined")
    }

    // Mock the tracker's resetSession to throw an error
    const originalResetSession = copilotSessionTracker.resetSession
    copilotSessionTracker.resetSession = mock(async () => {
      throw new Error("Session not found")
    })

    try {
      // Call the reset hook - should not throw
      const result = await resetHook({
        sessionID: "non-existent-session",
      })

      // Hook should handle error gracefully
      expect(result).toBeUndefined()
    } finally {
      // Restore original method
      copilotSessionTracker.resetSession = originalResetSession
    }
  })
})
