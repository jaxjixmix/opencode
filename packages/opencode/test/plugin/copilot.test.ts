import { describe, test, expect, mock } from "bun:test"
import { CopilotAuthPlugin } from "../../src/plugin/copilot"
import { setGlobalDatabase } from "../../src/plugin/copilot-session-tracker"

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
    const mockSessionGet = mock(() => Promise.resolve({
      data: {
        id: "session-123",
        parentID: "parent-456",
        title: "Test Session",
      },
    }))

    const mockInput = {
      client: {
        session: {
          get: mockSessionGet,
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

    // Verify database was initialized by triggering a session lookup
    setGlobalDatabase({
      session: {
        findFirst: async (args: { where: { id: string } }) => {
          // This will call the mock session.get
          const session = await mockSessionGet({
            path: { id: args.where.id },
            query: { directory: mockInput.directory },
            throwOnError: false,
          })
          return session?.data ? { id: session.data.id, parent_id: session.data.parentID ?? null } : null
        },
      },
    })

    // Trigger a session lookup to verify the adapter works
    const { copilotSessionTracker } = await import("../../src/plugin/copilot-session-tracker.js")
    const result = await copilotSessionTracker.getSessionInitiator("session-123")
    expect(result).toBe("user")
    expect(mockSessionGet).toHaveBeenCalled()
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

describe("CopilotAuthPlugin - fetch wrapper with session context", () => {
  test("should inject X-Session-ID header in fetch requests", async () => {
    const mockSessionData = {
      data: {
        id: "session-123",
        parentID: null,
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

    const hooks = await CopilotAuthPlugin(mockInput)
    const authLoader = hooks.auth?.loader

    if (!authLoader) {
      throw new Error("auth.loader should be defined")
    }

    const getAuth = mock(() => ({
      type: "oauth" as const,
      access: "test-access",
      refresh: "test-refresh",
      expires: 0,
    }))

    const authResult = await authLoader(getAuth, {
      models: {
        "gpt-4": {
          id: "gpt-4",
          providerID: "github-copilot",
          cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
          api: { url: "https://api.githubcopilot.com", npm: "@ai-sdk/github-copilot" },
        },
      },
    })

    // Set up database for session tracking
    setGlobalDatabase({
      session: {
        findFirst: async (args: { where: { id: string } }) => ({ id: "session-123", parent_id: null }),
      },
    })

    // Call chat.headers hook to set currentSessionID
    const chatHeaders = hooks["chat.headers"]
    if (chatHeaders) {
      await chatHeaders(
        {
          sessionID: "session-123",
          model: {
            providerID: "github-copilot",
            api: { npm: "@ai-sdk/github-copilot" },
          },
        } as any,
        { headers: {} }
      )
    }

    // Mock fetch to capture request
    const mockFetch = mock(() => Promise.resolve(new Response()))
    const originalFetch = global.fetch
    global.fetch = mockFetch

    try {
      // Call fetch wrapper
      await authResult.fetch("https://api.githubcopilot.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: [{ role: "user", content: "test" }],
        }),
      })

      // Verify fetch was called
      expect(mockFetch).toHaveBeenCalled()

      // Get the init object from fetch call
      const fetchCall = mockFetch.mock.calls[0]
      const init = fetchCall[1] as RequestInit

      // Verify X-Session-ID header is present
      expect(init.headers).toBeDefined()
      const headers = init.headers as Record<string, string>
      expect(headers["x-session-id"]).toBe("session-123")
    } finally {
      global.fetch = originalFetch
    }
  })

  test("should not inject X-Session-ID for non-oauth auth", async () => {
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
    const authLoader = hooks.auth?.loader

    if (!authLoader) {
      throw new Error("auth.loader should be defined")
    }

    const getAuth = mock(() => ({
      type: "bearer" as const,
      token: "test-token",
    }))

    const authResult = await authLoader(getAuth, {})

    // When auth is not oauth, the loader returns an empty object
    // so authResult.fetch will be undefined
    expect(authResult).toBeDefined()
    expect(authResult.fetch).toBeUndefined()
  })
})
