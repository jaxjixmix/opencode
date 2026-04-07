import { describe, test, expect, mock } from "bun:test"
import { CopilotAuthPlugin } from "../../src/plugin/copilot"
import { copilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotAuthPlugin - reset", () => {
  test("tracker reset makes next getInitiator return 'user'", () => {
    copilotSessionTracker.reset()
    expect(copilotSessionTracker.getInitiator()).toBe("user")
    expect(copilotSessionTracker.getInitiator()).toBe("agent")

    copilotSessionTracker.reset()
    expect(copilotSessionTracker.getInitiator()).toBe("user")
    expect(copilotSessionTracker.getInitiator()).toBe("agent")
  })

  test("plugin hooks are returned without reset hook", async () => {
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

    expect(hooks).toBeDefined()
    expect(hooks.auth).toBeDefined()
    expect((hooks as any)["experimental.session.reset"]).toBeUndefined()
  })
})
