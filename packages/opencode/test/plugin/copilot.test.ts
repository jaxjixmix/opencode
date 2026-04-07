import { describe, test, expect, mock } from "bun:test"
import { CopilotAuthPlugin } from "../../src/plugin/copilot"
import { copilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotAuthPlugin", () => {
  test("should return hooks with auth provider", async () => {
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

    const hooks = await CopilotAuthPlugin(mockInput as any)

    expect(hooks).toBeDefined()
    expect(hooks.auth).toBeDefined()
    expect(hooks.auth?.provider).toBe("github-copilot")
  })

  test("should not have experimental.session.reset hook", async () => {
    const mockInput = {
      client: {
        session: {
          get: mock(() => Promise.resolve({ data: null })),
        },
      },
      directory: "/test/dir",
      serverUrl: new URL("http://localhost:3000"),
      project: { id: "test-project" } as any,
      worktree: "/test/worktree",
      $: {} as any,
    }

    const hooks = await CopilotAuthPlugin(mockInput as any)
    expect((hooks as any)["experimental.session.reset"]).toBeUndefined()
  })
})

describe("CopilotAuthPlugin - fetch wrapper with session context", () => {
  test("should inject X-Session-ID header in fetch requests", async () => {
    copilotSessionTracker.reset()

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

    const hooks = await CopilotAuthPlugin(mockInput as any)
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

    const authResult = await authLoader(
      getAuth as any,
      {
        models: {
          "gpt-4": {
            id: "gpt-4",
            providerID: "github-copilot",
            cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
            api: { id: "github-copilot", url: "https://api.githubcopilot.com", npm: "@ai-sdk/github-copilot" },
          },
        },
      } as any,
    )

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
        { headers: {} },
      )
    }

    // Mock fetch to capture request
    const mockFetch = mock(() => Promise.resolve(new Response()))
    const originalFetch = global.fetch
    global.fetch = mockFetch as any

    try {
      await authResult.fetch!("https://api.githubcopilot.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: [{ role: "user", content: "test" }],
        }),
      })

      expect(mockFetch).toHaveBeenCalled()

      const fetchCall = mockFetch.mock.calls[0] as unknown as [string, RequestInit]
      const init = fetchCall[1]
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

    const hooks = await CopilotAuthPlugin(mockInput as any)
    const authLoader = hooks.auth?.loader

    if (!authLoader) {
      throw new Error("auth.loader should be defined")
    }

    const getAuth = mock(() => ({
      type: "bearer" as const,
      token: "test-token",
    }))

    const authResult = await authLoader(getAuth as any, {} as any)

    expect(authResult).toBeDefined()
    expect(authResult.fetch).toBeUndefined()
  })
})
