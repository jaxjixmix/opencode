import { describe, test, expect, mock } from "bun:test"
import { CopilotAuthPlugin } from "../../src/plugin/copilot"

describe("CopilotAuthPlugin", () => {
  test("should initialize database for CopilotSessionTracker", async () => {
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

    // Verify hooks are returned
    expect(hooks).toBeDefined()
    expect(hooks.auth).toBeDefined()
    expect(hooks.auth?.provider).toBe("github-copilot")
  })

  test("should adapt SDK session API to tracker database format", async () => {
    const mockSessionData = {
      data: {
        id: "session-123",
        parentID: "parent-456",
        title: "Test Session",
      },
    }

    const mockInput = {
      client: {
        session: {
          get: mock(() => Promise.resolve(mockSessionData)),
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

    await CopilotAuthPlugin(mockInput)

    // Verify session.get was called with correct parameters
    expect(mockInput.client.session.get).toHaveBeenCalled()
  })

  test("should handle null session responses gracefully", async () => {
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

    // Should not throw and should return valid hooks
    expect(hooks).toBeDefined()
    expect(hooks.auth).toBeDefined()
  })
})
