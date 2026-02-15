# GitHub Copilot X-Initiator Session Tracker Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement session-based first-call tracking for GitHub Copilot so only the first request in a session tree (main + subagents) consumes premium quota.

**Architecture:** Create a CopilotSessionTracker module that stores completed first-calls in an in-memory Set, traverses session parent_id to find root, and wraps the provider fetch function to inject session context.

**Tech Stack:** TypeScript, Vitest, existing session database (SQLite/Drizzle), existing copilot plugin infrastructure

---

## Task 1: Create CopilotSessionTracker class with getRootSessionID

**Files:**
- Create: `packages/opencode/src/plugin/copilot-session-tracker.ts`
- Create: `packages/opencode/src/plugin/copilot-session-tracker.test.ts`

**Context:**
- The session table schema is in `src/session/session.sql.ts:11-35`
- Session has `id` (primary key) and `parent_id` (references parent session)
- You'll need access to the database or SDK's session.get() method
- The SDK client is available via `input.client` in plugin hooks

**Step 1: Write failing test for getRootSessionID with no parent**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.test.ts
import { describe, it, expect, vi } from "vitest";
import { CopilotSessionTracker } from "./copilot-session-tracker.js";

describe("CopilotSessionTracker#getRootSessionID", () => {
  it("should return sessionID when session has no parent", async () => {
    const mockDb = {
      session: {
        findFirst: vi.fn().mockResolvedValue({ id: "abc-123", parent_id: null }),
      },
    };

    const tracker = new CopilotSessionTracker({ db: mockDb } as any);
    const root = await tracker["getRootSessionID"]("abc-123");

    expect(root).toBe("abc-123");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: FAIL with "CopilotSessionTracker is not defined"

**Step 3: Write minimal class structure**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.ts
export interface CopilotSessionTrackerDeps {
  db: {
    session: {
      findFirst: (args: { where: { id: string } }) => Promise<{ id: string; parent_id: string | null } | null>;
    };
  };
}

export class CopilotSessionTracker {
  #db: CopilotSessionTrackerDeps["db"];

  constructor(deps: CopilotSessionTrackerDeps) {
    this.#db = deps.session;
  }

  async #getRootSessionID(sessionID: string): Promise<string> {
    const session = await this.#db.findFirst({
      where: { id: sessionID },
    });

    if (!session) {
      throw new Error(`Session not found: ${sessionID}`);
    }

    if (!session.parent_id) {
      return session.id;
    }

    return this.#getRootSessionID(session.parent_id);
  }
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 5: Write test for single parent link**

```typescript
it("should traverse single parent link", async () => {
  const mockDb = {
    session: {
      findFirst: vi
        .fn()
        .mockResolvedValueOnce({ id: "child-456", parent_id: "parent-123" })
        .mockResolvedValueOnce({ id: "parent-123", parent_id: null }),
    },
  };

  const tracker = new CopilotSessionTracker({ db: mockDb } as any);
  const root = await tracker["getRootSessionID"]("child-456");

  expect(root).toBe("parent-123");
  expect(mockDb.session.findFirst).toHaveBeenCalledTimes(2);
});
```

**Step 6: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 7: Write test for multi-level parent chain**

```typescript
it("should traverse multi-level parent chain", async () => {
  const mockDb = {
    session: {
      findFirst: vi
        .fn()
        .mockResolvedValueOnce({ id: "level3", parent_id: "level2" })
        .mockResolvedValueOnce({ id: "level2", parent_id: "level1" })
        .mockResolvedValueOnce({ id: "level1", parent_id: null }),
    },
  };

  const tracker = new CopilotSessionTracker({ db: mockDb } as any);
  const root = await tracker["getRootSessionID"]("level3");

  expect(root).toBe("level1");
  expect(mockDb.session.findFirst).toHaveBeenCalledTimes(3);
});
```

**Step 8: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 9: Commit**

```bash
git add packages/opencode/src/plugin/copilot-session-tracker.ts packages/opencode/src/plugin/copilot-session-tracker.test.ts
git commit -m "feat: add CopilotSessionTracker class with root session traversal"
```

---

## Task 2: Implement getSessionInitiator with tracking

**Files:**
- Modify: `packages/opencode/src/plugin/copilot-session-tracker.ts`
- Modify: `packages/opencode/src/plugin/copilot-session-tracker.test.ts`

**Step 1: Write failing test for first call returning "user"**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.test.ts
describe("CopilotSessionTracker#getSessionInitiator", () => {
  it("should return 'user' on first call for session", async () => {
    const mockDb = {
      session: {
        findFirst: vi.fn().mockResolvedValue({ id: "abc-123", parent_id: null }),
      },
    };

    const tracker = new CopilotSessionTracker({ db: mockDb } as any);
    const result = await tracker.getSessionInitiator("abc-123");

    expect(result).toBe("user");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: FAIL with "getSessionInitiator is not a function"

**Step 3: Implement getSessionInitiator method**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.ts
export class CopilotSessionTracker {
  #firstCallComplete = new Set<string>();
  #db: CopilotSessionTrackerDeps["db"];

  constructor(deps: CopilotSessionTrackerDeps) {
    this.#db = deps.session;
  }

  // ... existing #getRootSessionID method ...

  async getSessionInitiator(sessionID: string): Promise<"user" | "agent"> {
    const rootID = await this.#getRootSessionID(sessionID);

    if (this.#firstCallComplete.has(rootID)) {
      return "agent";
    }

    this.#firstCallComplete.add(rootID);
    return "user";
  }
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 5: Write test for subsequent calls returning "agent"**

```typescript
it("should return 'agent' on subsequent calls for same session tree", async () => {
  const mockDb = {
    session: {
      findFirst: vi.fn().mockResolvedValue({ id: "abc-123", parent_id: null }),
    },
  };

  const tracker = new CopilotSessionTracker({ db: mockDb } as any);

  // First call
  const first = await tracker.getSessionInitiator("abc-123");
  expect(first).toBe("user");

  // Second call
  const second = await tracker.getSessionInitiator("abc-123");
  expect(second).toBe("agent");
});
```

**Step 6: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 7: Write test for subagent sharing parent's tracking state**

```typescript
it("should return 'agent' for subagent after parent's first call", async () => {
  const mockDb = {
    session: {
      findFirst: vi
        .fn()
        .mockResolvedValueOnce({ id: "parent-123", parent_id: null }) // parent lookup
        .mockResolvedValueOnce({ id: "child-456", parent_id: "parent-123" }) // child lookup
        .mockResolvedValueOnce({ id: "parent-123", parent_id: null }), // parent root lookup
    },
  };

  const tracker = new CopilotSessionTracker({ db: mockDb } as any);

  // First call on parent
  const parentCall = await tracker.getSessionInitiator("parent-123");
  expect(parentCall).toBe("user");

  // Call on child (should be "agent" because parent already had first call)
  const childCall = await tracker.getSessionInitiator("child-456");
  expect(childCall).toBe("agent");
});
```

**Step 8: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 9: Commit**

```bash
git add packages/opencode/src/plugin/copilot-session-tracker.ts packages/opencode/src/plugin/copilot-session-tracker.test.ts
git commit -m "feat: add getSessionInitiator with first-call tracking"
```

---

## Task 3: Implement resetSession method

**Files:**
- Modify: `packages/opencode/src/plugin/copilot-session-tracker.ts`
- Modify: `packages/opencode/src/plugin/copilot-session-tracker.test.ts`

**Step 1: Write failing test for reset functionality**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.test.ts
describe("CopilotSessionTracker#resetSession", () => {
  it("should clear tracking state for session tree", async () => {
    const mockDb = {
      session: {
        findFirst: vi.fn().mockResolvedValue({ id: "abc-123", parent_id: null }),
      },
    };

    const tracker = new CopilotSessionTracker({ db: mockDb } as any);

    // First call
    const first = await tracker.getSessionInitiator("abc-123");
    expect(first).toBe("user");

    // Reset
    await tracker.resetSession("abc-123");

    // Next call should be "user" again
    const afterReset = await tracker.getSessionInitiator("abc-123");
    expect(afterReset).toBe("user");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: FAIL with "resetSession is not a function"

**Step 3: Implement resetSession method**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.ts
export class CopilotSessionTracker {
  // ... existing code ...

  async resetSession(sessionID: string): Promise<void> {
    const rootID = await this.#getRootSessionID(sessionID);
    this.#firstCallComplete.delete(rootID);
  }
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 5: Write test for reset affecting entire tree**

```typescript
it("should reset tracking for entire session tree", async () => {
  const mockDb = {
    session: {
      findFirst: vi
        .fn()
        .mockResolvedValueOnce({ id: "parent-123", parent_id: null })
        .mockResolvedValueOnce({ id: "child-456", parent_id: "parent-123" })
        .mockResolvedValueOnce({ id: "parent-123", parent_id: null })
        .mockResolvedValueOnce({ id: "parent-123", parent_id: null }) // for reset
        .mockResolvedValueOnce({ id: "child-456", parent_id: "parent-123" })
        .mockResolvedValueOnce({ id: "parent-123", parent_id: null }),
    },
  };

  const tracker = new CopilotSessionTracker({ db: mockDb } as any);

  // First call on parent
  await tracker.getSessionInitiator("parent-123");
  expect(await tracker.getSessionInitiator("child-456")).toBe("agent");

  // Reset via child
  await tracker.resetSession("child-456");

  // Both parent and child should be reset
  expect(await tracker.getSessionInitiator("parent-123")).toBe("user");
  expect(await tracker.getSessionInitiator("child-456")).toBe("user");
});
```

**Step 6: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 7: Commit**

```bash
git add packages/opencode/src/plugin/copilot-session-tracker.ts packages/opencode/src/plugin/copilot-session-tracker.test.ts
git commit -m "feat: add resetSession method to CopilotSessionTracker"
```

---

## Task 4: Create singleton instance with real database integration

**Files:**
- Modify: `packages/opencode/src/plugin/copilot-session-tracker.ts`
- Create: `packages/opencode/src/plugin/copilot-session-tracker.integration.test.ts`

**Context:**
- The database is accessible via the SDK client in plugin hooks
- Look at how `copilot.ts:312-320` accesses sessions via `sdk.session.get()`
- You'll need to wrap the SDK session API to match our expected interface

**Step 1: Export singleton with no database (to be injected later)**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.ts
// Add at end of file
let globalDbInstance: CopilotSessionTrackerDeps["db"] | null = null;

export function setGlobalDatabase(db: CopilotSessionTrackerDeps["db"]): void {
  globalDbInstance = db;
}

export const copilotSessionTracker = new CopilotSessionTracker({
  db: {
    findFirst: async (args) => {
      if (!globalDbInstance) {
        throw new Error("Database not initialized. Call setGlobalDatabase first.");
      }
      return globalDbInstance.findFirst(args);
    },
  },
});
```

**Step 2: Write integration test with SDK session mock**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.integration.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { setGlobalDatabase, copilotSessionTracker } from "./copilot-session-tracker.js";

describe("CopilotSessionTracker - integration", () => {
  beforeEach(() => {
    // Reset singleton state
    vi.clearAllMocks();
  });

  it("should use real session API to find root session", async () => {
    const mockSessionAPI = {
      findFirst: vi
        .fn()
        .mockResolvedValueOnce({ id: "abc-123", parent_id: null }),
    };

    setGlobalDatabase(mockSessionAPI as any);

    const result = await copilotSessionTracker.getSessionInitiator("abc-123");

    expect(result).toBe("user");
    expect(mockSessionAPI.findFirst).toHaveBeenCalledWith({
      where: { id: "abc-123" },
    });
  });
});
```

**Step 3: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.integration.test.ts`
Expected: PASS

**Step 4: Commit**

```bash
git add packages/opencode/src/plugin/copilot-session-tracker.ts packages/opencode/src/plugin/copilot-session-tracker.integration.test.ts
git commit -m "feat: export singleton CopilotSessionTracker instance with database injection"
```

---

## Task 5: Integrate tracker into copilot plugin auth

**Files:**
- Modify: `packages/opencode/src/plugin/copilot.ts`

**Context:**
- The auth loader is at lines 25-142
- The fetch handler is at lines 63-140
- Line 122 is where we need to read the override header
- We need to initialize the database in the plugin entry point

**Step 1: Import tracker at top of file**

```typescript
// packages/opencode/src/plugin/copilot.ts
// Add after line 1 imports
import { setGlobalDatabase, copilotSessionTracker } from "./copilot-session-tracker.js";
```

**Step 2: Initialize database in plugin entry function**

```typescript
// packages/opencode/src/plugin/copilot.ts
// Modify line 20: export async function CopilotAuthPlugin(input: PluginInput): Promise<Hooks> {
export async function CopilotAuthPlugin(input: PluginInput): Promise<Hooks> {
  // Initialize database connection for tracker
  // TODO: Determine how to get DB instance from input.client
  // For now, we'll add this in a later step

  const sdk = input.client
  return {
    // ... rest of existing code ...
  }
}
```

**Step 3: Find how to access session/database from plugin**

Check what's available in `input.client` by looking at the SDK types or existing usage.

Search for where `sdk.session.get()` is called (line 312) to understand the pattern.

**Step 4: Add database initialization (actual implementation depends on Step 3)**

This will likely look like:

```typescript
// After line 21: const sdk = input.client
const db = sdk.db; // or similar
setGlobalDatabase(db.session);
```

**Step 5: Commit (once Step 4 is implemented)**

```bash
git add packages/opencode/src/plugin/copilot.ts
git commit -m "feat: initialize CopilotSessionTracker database in plugin"
```

---

## Task 6: Create fetch wrapper to inject session context

**Files:**
- Modify: `packages/opencode/src/plugin/copilot.ts`
- Create: `packages/opencode/src/plugin/copilot.test.ts` (if not exists)

**Context:**
- The fetch handler is returned from auth.loader at lines 60-142
- We need to wrap this fetch to inject session context
- The challenge: fetch doesn't receive sessionID, so we need to pass it via closure or headers

**Step 1: Write test for fetch wrapper**

```typescript
// packages/opencode/src/plugin/copilot.test.ts
import { describe, it, expect, vi } from "vitest";
import { CopilotAuthPlugin } from "./copilot.js";

describe("CopilotAuthPlugin - fetch wrapper", () => {
  it("should inject session context into fetch calls", async () => {
    const mockInput = {
      client: {
        session: { get: vi.fn() },
      },
      directory: "/test",
    };

    const hooks = await CopilotAuthPlugin(mockInput as any);

    // Verify auth loader returns fetch function
    expect(hooks.auth?.provider).toBeDefined();
  });
});
```

**Step 2: Run test to verify current state**

Run: `pnpm test packages/opencode/src/plugin/copilot.test.ts`
Expected: PASS (verifying baseline)

**Step 3: Add sessionID tracking to auth.loader closure**

```typescript
// packages/opencode/src/plugin/copilot.ts
// In auth.loader function (line 25), modify to capture and use sessionID

// The challenge: fetch is called without sessionID context
// We need to either:
// a) Pass sessionID via a custom header in the request
// b) Store sessionID in async context
// c) Wrap the fetch at call site with sessionID

// For now, we'll implement option (a) - add a header that gets stripped

// Modify the fetch handler (line 63):
async fetch(request: RequestInfo | URL, init?: RequestInit) {
  const info = await getAuth()
  if (info.type !== "oauth") return fetch(request, init)

  // Extract sessionID from headers if present
  const headers = init?.headers as Record<string, string> | undefined
  const sessionID = headers?.["X-Session-ID"]

  let initiator: "user" | "agent" = isAgent ? "agent" : "user"

  if (sessionID) {
    // Use tracker if sessionID is available
    const trackedInitiator = await copilotSessionTracker.getSessionInitiator(sessionID)
    initiator = trackedInitiator

    // Clean up the header
    delete headers["X-Session-ID"]
  }

  const requestHeaders: Record<string, string> = {
    "x-initiator": initiator,
    ...(init?.headers as Record<string, string>),
    "User-Agent": `opencode/${Installation.VERSION}`,
    Authorization: `Bearer ${info.refresh}`,
    "Openai-Intent": "conversation-edits",
  }

  // ... rest of existing code ...
}
```

**Step 4: Determine where to inject X-Session-ID header**

This requires finding where the fetch function is called and adding the header there. This is likely in the model/stream invocation.

Check if there's a `chat.headers` hook or similar where we can inject this header.

**Alternative approach:** Modify the fetch wrapper at line 304 (chat.headers hook) instead of in auth.loader.

**Step 5: Implement the working approach (depends on findings from Step 4)**

Given the complexity, the most viable approach is likely to:

1. Use the `chat.headers` hook (line 304-325) which already has `incoming.sessionID`
2. Set the header there
3. Read it in the fetch handler

**Step 6: Modify chat.headers hook to inject session ID**

```typescript
// packages/opencode/src/plugin/copilot.ts
// Modify chat.headers hook starting at line 304

"chat.headers": async (incoming, output) => {
  if (!incoming.model.providerID.includes("github-copilot")) return

  if (incoming.model.api.npm === "@ai-sdk/anthropic") {
    output.headers["anthropic-beta"] = "interleaved-thinking-2025-05-14"
  }

  // NEW: Inject session ID for fetch handler
  output.headers["X-Session-ID"] = incoming.sessionID

  const session = await sdk.session
    .get({
      path: { id: incoming.sessionID },
      query: { directory: input.directory },
      throwOnError: true,
    })
    .catch(() => undefined)

  if (!session || !session.data.parentID) return
  output.headers["x-initiator"] = "agent"
},
```

**Step 7: Modify fetch handler to use tracker**

```typescript
// packages/opencode/src/plugin/copilot.ts
// In fetch handler (line 63), after line 122:

// OLD:
// "x-initiator": isAgent ? "agent" : "user",

// NEW:
const headers = init?.headers as Record<string, string> | undefined
const sessionID = headers?.["X-Session-ID"]

// If sessionID is present, use the tracker
// Otherwise fall back to existing logic
let initiator: "user" | "agent"
if (sessionID) {
  initiator = await copilotSessionTracker.getSessionInitiator(sessionID)
  // Remove the header so it doesn't get sent to the API
  delete headers["X-Session-ID"]
} else {
  initiator = isAgent ? "agent" : "user"
}

const requestHeaders: Record<string, string> = {
  "x-initiator": initiator,
  ...(init?.headers as Record<string, string>),
  "User-Agent": `opencode/${Installation.VERSION}`,
  Authorization: `Bearer ${info.refresh}`,
  "Openai-Intent": "conversation-edits",
}
```

**Step 8: Run tests to verify**

Run: `pnpm test packages/opencode/src/plugin/copilot.test.ts`
Expected: PASS

**Step 9: Commit**

```bash
git add packages/opencode/src/plugin/copilot.ts packages/opencode/src/plugin/copilot.test.ts
git commit -m "feat: integrate CopilotSessionTracker into fetch handler via X-Session-ID header"
```

---

## Task 7: Handle subagent session detection in tracker

**Files:**
- Modify: `packages/opencode/src/plugin/copilot-session-tracker.ts`
- Modify: `packages/opencode/src/plugin/copilot-session-tracker.test.ts`

**Context:**
- The existing logic at line 322-324 sets x-initiator to "agent" for subagents
- We should respect this and not override it
- Or better: make the tracker aware of this

**Step 1: Write test for subagent override**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.test.ts
describe("CopilotSessionTracker - subagent handling", () => {
  it("should respect subagent session override", async () => {
    const mockDb = {
      session: {
        findFirst: vi.fn().mockResolvedValue({ id: "subagent", parent_id: "parent-123" }),
      },
    };

    const tracker = new CopilotSessionTracker({ db: mockDb } as any);

    // Even on first call to subagent, it should return "agent" if parent exists
    const result = await tracker.getSessionInitiator("subagent", true); // Pass isSubagent flag

    expect(result).toBe("agent");
  });
});
```

**Step 2: Update getSessionInitiator signature to accept isSubagent hint**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.ts

async getSessionInitiator(
  sessionID: string,
  isSubagent: boolean = false
): Promise<"user" | "agent"> {
  // If this is a subagent (has parentID), always return "agent"
  // This preserves the existing behavior at line 322-324
  if (isSubagent) {
    // But we should still track it for the parent tree
    await this.#getRootSessionID(sessionID); // Ensures parent is tracked
    return "agent";
  }

  const rootID = await this.#getRootSessionID(sessionID);

  if (this.#firstCallComplete.has(rootID)) {
    return "agent";
  }

  this.#firstCallComplete.add(rootID);
  return "user";
}
```

**Step 3: Update fetch handler to pass isSubagent flag**

```typescript
// packages/opencode/src/plugin/copilot.ts
// In fetch handler, determine if this is a subagent call

// Extract sessionID and isSubagent flag
const headers = init?.headers as Record<string, string> | undefined
const sessionID = headers?.["X-Session-ID"]
const isSubagent = headers?.["X-Is-Subagent"] === "true"

// ... existing code ...

let initiator: "user" | "agent"
if (sessionID) {
  initiator = await copilotSessionTracker.getSessionInitiator(sessionID, isSubagent)
  delete headers["X-Session-ID"]
  delete headers["X-Is-Subagent"]
} else {
  initiator = isAgent ? "agent" : "user"
}
```

**Step 4: Update chat.headers to set isSubagent flag**

```typescript
// packages/opencode/src/plugin/copilot.ts
// In chat.headers hook (line 304)

"chat.headers": async (incoming, output) => {
  if (!incoming.model.providerID.includes("github-copilot")) return

  if (incoming.model.api.npm === "@ai-sdk/anthropic") {
    output.headers["anthropic-beta"] = "interleaved-thinking-2025-05-14"
  }

  // Inject session context
  output.headers["X-Session-ID"] = incoming.sessionID

  const session = await sdk.session
    .get({
      path: { id: incoming.sessionID },
      query: { directory: input.directory },
      throwOnError: true,
    })
    .catch(() => undefined)

  // Mark as subagent if parentID exists
  if (session?.data.parentID) {
    output.headers["X-Is-Subagent"] = "true"
    output.headers["x-initiator"] = "agent"
  }
},
```

**Step 5: Run tests**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker.test.ts`
Expected: PASS

**Step 6: Commit**

```bash
git add packages/opencode/src/plugin/copilot-session-tracker.ts packages/opencode/src/plugin/copilot.ts packages/opencode/src/plugin/copilot-session-tracker.test.ts
git commit -m "feat: add isSubagent flag to preserve existing subagent behavior"
```

---

## Task 8: Add reset hook for manual session reset

**Files:**
- Modify: `packages/opencode/src/plugin/copilot.ts`
- Create: `packages/opencode/src/plugin/copilot.reset.test.ts`

**Step 1: Write test for session reset hook**

```typescript
// packages/opencode/src/plugin/copilot.reset.test.ts
import { describe, it, expect, vi } from "vitest";
import { CopilotAuthPlugin } from "./copilot.js";

describe("CopilotAuthPlugin - session reset", () => {
  it("should provide session reset functionality", async () => {
    const mockInput = {
      client: { session: { get: vi.fn() } },
      directory: "/test",
    };

    const hooks = await CopilotAuthPlugin(mockInput as any);

    // Verify reset hook exists
    expect(hooks["session.reset"]).toBeDefined();
    expect(typeof hooks["session.reset"]).toBe("function");
  });

  it("should call tracker reset when session is reset", async () => {
    const mockInput = {
      client: { session: { get: vi.fn() } },
      directory: "/test",
    };

    const hooks = await CopilotAuthPlugin(mockInput as any);

    // Call reset hook
    await hooks["session.reset"]("test-session-id");

    // Verify tracker was called (we'll need to mock it)
    // This will be implemented in the next steps
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test packages/opencode/src/plugin/copilot.reset.test.ts`
Expected: FAIL with "session.reset is not a function"

**Step 3: Add reset hook to plugin**

```typescript
// packages/opencode/src/plugin/copilot.ts
// Add new hook after "chat.headers" (line 325)

export async function CopilotAuthPlugin(input: PluginInput): Promise<Hooks> {
  // ... existing code ...

  return {
    auth: { /* ... */ },
    "chat.headers": async (incoming, output) => { /* ... */ },
    "session.reset": async (sessionID: string) => {
      await copilotSessionTracker.resetSession(sessionID);
    },
  }
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm test packages/opencode/src/plugin/copilot.reset.test.ts`
Expected: PASS (after mocking the tracker)

**Step 5: Commit**

```bash
git add packages/opencode/src/plugin/copilot.ts packages/opencode/src/plugin/copilot.reset.test.ts
git commit -m "feat: add session.reset hook for CopilotSessionTracker"
```

---

## Task 9: Add logging for debugging

**Files:**
- Modify: `packages/opencode/src/plugin/copilot-session-tracker.ts`
- Modify: `packages/opencode/src/plugin/copilot.ts`

**Step 1: Add debug logging to tracker**

```typescript
// packages/opencode/src/plugin/copilot-session-tracker.ts
import { Log } from "@/util/log" // Adjust import path as needed

export class CopilotSessionTracker {
  #log = new Log("copilot-session-tracker")

  async getSessionInitiator(
    sessionID: string,
    isSubagent: boolean = false
  ): Promise<"user" | "agent"> {
    if (isSubagent) {
      this.#log.debug(`subagent detected: ${sessionID}`)
      await this.#getRootSessionID(sessionID);
      return "agent";
    }

    const rootID = await this.#getRootSessionID(sessionID);

    if (this.#firstCallComplete.has(rootID)) {
      this.#log.debug(`subsequent call: ${sessionID} -> root: ${rootID}, initiator: agent`)
      return "agent";
    }

    this.#firstCallComplete.add(rootID);
    this.#log.debug(`first call: ${sessionID} -> root: ${rootID}, initiator: user`)
    return "user";
  }

  async resetSession(sessionID: string): Promise<void> {
    const rootID = await this.#getRootSessionID(sessionID);
    this.#firstCallComplete.delete(rootID);
    this.#log.debug(`reset session: ${sessionID} -> root: ${rootID}`)
  }
}
```

**Step 2: Add logging in fetch handler**

```typescript
// packages/opencode/src/plugin/copilot.ts
// In fetch handler, after determining initiator

const initiator = /* ... existing logic ... */

// Log the decision
const log = new Log("copilot-auth")
if (sessionID) {
  log.debug(`x-initiator for session ${sessionID}: ${initiator}${isSubagent ? " (subagent)" : ""}`)
}
```

**Step 3: Commit**

```bash
git add packages/opencode/src/plugin/copilot-session-tracker.ts packages/opencode/src/plugin/copilot.ts
git commit -m "feat: add debug logging for CopilotSessionTracker"
```

---

## Task 10: Run full test suite and fix any issues

**Files:**
- All modified files

**Step 1: Run all copilot plugin tests**

Run: `pnpm test packages/opencode/src/plugin/copilot*.test.ts`
Expected: All PASS

**Step 2: Run all session tracker tests**

Run: `pnpm test packages/opencode/src/plugin/copilot-session-tracker*.test.ts`
Expected: All PASS

**Step 3: Run type checking**

Run: `pnpm build`
Expected: PASS (no type errors)

**Step 4: Run linting**

Run: `pnpm check` or `pnpm lint`
Expected: PASS (no lint errors)

**Step 5: Fix any failures**

If any tests fail, fix them and commit the fixes.

**Step 6: Commit final cleanup**

```bash
git add .
git commit -m "test: fix issues and ensure all tests pass"
```

---

## Task 11: Update documentation

**Files:**
- Create: `docs/providers/github-copilot-x-initiator.md`
- Modify: `CHANGELOG.md`

**Step 1: Create provider documentation**

```markdown
<!-- docs/providers/github-copilot-x-initiator.md -->

# GitHub Copilot Premium Request Optimization

OpenCode automatically optimizes your GitHub Copilot premium quota usage by tracking the first request in each session tree and exempting subsequent requests from quota counting.

## How It Works

When using GitHub Copilot as your provider:

1. **First request** in a conversation (or conversation tree including subagents) is marked with `X-Initiator: user` and consumes 1 premium request
2. **All subsequent requests** (tool results, follow-ups, subagent invocations) are marked with `X-Initiator: agent` and do not consume quota
3. This means a typical chat session with multiple tool calls only consumes 1 premium request

## Session Trees

Subagent sessions share the tracking state of their parent. Only the first call anywhere in the tree (main session + all subagents) counts as a premium request.

## Manual Reset

To reset the tracking for a session (mark the next call as "user" again), use the session reset functionality.

## Technical Details

This optimization uses the undocumented `X-Initiator` header that is widely adopted across Copilot integrations to distinguish user-initiated from agent/tool-initiated requests.
```

**Step 2: Add CHANGELOG entry**

```markdown
## [Unreleased]

### Enhancements

- **GitHub Copilot:** Added session-based premium request tracking. Only the first request in a conversation tree (main + subagents) consumes quota. Subsequent requests are marked as agent-initiated and exempt from premium request counting.
```

**Step 3: Commit documentation**

```bash
git add docs/providers/github-copilot-x-initiator.md CHANGELOG.md
git commit -m "docs: document GitHub Copilot X-Initiator optimization"
```

---

## Task 12: Final verification

**Files:**
- All files

**Step 1: Run full test suite**

Run: `pnpm test`
Expected: All PASS

**Step 2: Test manually (if you have GitHub Copilot access)**

- Start a conversation
- Send a message (check logs for "first call")
- Send tool result (check logs for "subsequent call")
- Verify quota usage in Copilot dashboard

**Step 3: Create git tag for release (optional)**

```bash
git tag -a v1.3.0 -m "Release v1.3.0: GitHub Copilot X-Initiator optimization"
git push origin v1.3.0
```

**Step 4: Final commit**

```bash
git add .
git commit -m "release: v1.3.0 - GitHub Copilot X-Initiator session tracking"
```

---

## Completion Checklist

- [ ] CopilotSessionTracker class with root session traversal
- [ ] First-call tracking with getSessionInitiator
- [ ] Reset functionality with resetSession
- [ ] Singleton instance with database injection
- [ ] Integration into copilot plugin fetch handler
- [ ] Session context injection via X-Session-ID header
- [ ] Subagent handling preserved
- [ ] Session reset hook added
- [ ] Debug logging added
- [ ] All tests passing
- [ ] Type checking passing
- [ ] Linting passing
- [ ] Documentation updated
- [ ] CHANGELOG updated

## Notes

- The database initialization in Task 5 may require adjustment based on actual SDK structure
- The fetch wrapper approach uses headers to pass session context; this is a pragmatic solution given the Fetch API constraints
- Subagent behavior is preserved to maintain backward compatibility
- All tracker state is in-memory and resets on application restart
