import { describe, test, expect } from "bun:test"
import { copilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotSessionTracker - integration", () => {
  test("singleton returns 'user' on first call after reset", () => {
    copilotSessionTracker.reset()
    expect(copilotSessionTracker.getInitiator()).toBe("user")
  })

  test("singleton returns 'agent' on subsequent calls", () => {
    copilotSessionTracker.reset()
    copilotSessionTracker.getInitiator()
    expect(copilotSessionTracker.getInitiator()).toBe("agent")
    expect(copilotSessionTracker.getInitiator()).toBe("agent")
  })

  test("reset allows next call to return 'user' again", () => {
    copilotSessionTracker.reset()
    copilotSessionTracker.getInitiator()
    expect(copilotSessionTracker.getInitiator()).toBe("agent")

    copilotSessionTracker.reset()
    expect(copilotSessionTracker.getInitiator()).toBe("user")
    expect(copilotSessionTracker.getInitiator()).toBe("agent")
  })
})
