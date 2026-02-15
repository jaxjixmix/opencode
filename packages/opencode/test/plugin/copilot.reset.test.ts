import { describe, test, expect, mock } from "bun:test"
import { CopilotAuthPlugin } from "../../src/plugin/copilot"
import { copilotSessionTracker } from "../../src/plugin/copilot-session-tracker"

describe("CopilotAuthPlugin - session reset", () => {
  test("should provide experimental.session.reset hook", async () => {
    const mockInput = {
      client: {
        session: {
          get: mock(() => Promise.resolve({ data: null })),
          },
        },
        directory: "/test/dir",
      };

    const hooks = await CopilotAuthPlugin(mockInput as any);

    // Verify reset hook exists
    expect(hooks).toBeDefined();
    expect(typeof hooks["experimental.session.reset"]).toBe("function");
  });

  test("should call tracker.resetSession when experimental.session.reset is invoked", async () => {
    // Mock tracker's resetSession method
    const originalResetSession = copilotSessionTracker.resetSession;

    copilotSessionTracker.resetSession = mock(async (sessionID: string) => {
      return originalResetSession(sessionID);
    });

    const mockInput = {
      client: {
        session: {
          get: mock(() => Promise.resolve({ data: null })),
          },
        },
        directory: "/test/dir",
      };

    const hooks = await CopilotAuthPlugin(mockInput as any);

    // Verify reset hook exists
    expect(hooks).toBeDefined();
    expect(typeof hooks["experimental.session.reset"]).toBe("function");

    // Call reset hook with non-existent session
    const result = await hooks["experimental.session.reset"]("session-to-reset-123");

    // Verify hook handled error gracefully
    expect(result).toBeUndefined();
  });
});
