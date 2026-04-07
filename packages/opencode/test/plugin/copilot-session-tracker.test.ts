import { describe, expect, test } from "bun:test"
import { copilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotSessionTracker", () => {
  test("should return 'user' on first call", () => {
    copilotSessionTracker.reset()
    expect(copilotSessionTracker.getInitiator()).toBe("user")
  })

  test("should return 'agent' on subsequent calls", () => {
    copilotSessionTracker.reset()
    copilotSessionTracker.getInitiator()
    expect(copilotSessionTracker.getInitiator()).toBe("agent")
    expect(copilotSessionTracker.getInitiator()).toBe("agent")
  })

  test("should return 'user' after reset", () => {
    copilotSessionTracker.reset()
    copilotSessionTracker.getInitiator()
    expect(copilotSessionTracker.getInitiator()).toBe("agent")

    copilotSessionTracker.reset()
    expect(copilotSessionTracker.getInitiator()).toBe("user")
  })

  test("should return 'agent' after reset and first call", () => {
    copilotSessionTracker.reset()
    copilotSessionTracker.getInitiator()
    copilotSessionTracker.reset()
    copilotSessionTracker.getInitiator()
    expect(copilotSessionTracker.getInitiator()).toBe("agent")
  })
})
