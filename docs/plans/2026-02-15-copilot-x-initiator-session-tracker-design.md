# GitHub Copilot X-Initiator Session Tracker Design

**Date:** 2026-02-15
**Author:** Claude Sonnet
**Status:** Design

## Problem Statement

GitHub Copilot premium quota is consumed per API request. The `X-Initiator` header allows agent/tool-initiated requests to be exempt from quota counting. Currently, OpenCode sets this header based on request content (checking if last message role is "user"), but this doesn't track session state - every request independently determines if it's agent or user initiated.

This means a conversation with multiple tool calls could consume multiple premium requests instead of just one.

## Solution Overview

Implement session-based first-call tracking for GitHub Copilot provider. Only the **first request in a session tree** (main session + all subagents) should set `X-Initiator: user`, with all subsequent requests in that tree marked as agent-initiated.

## Key Requirements

1. **Session tree tracking** - Share state across parent session and all subagent sessions
2. **In-memory storage** - Use `Set<string>` to track completed first calls
3. **GitHub Copilot only** - Only applies to `github-copilot` provider
4. **Reset capability** - Allow manual reset of session tracking state

## Architecture

### Components

#### 1. CopilotSessionTracker Module

**File:** `src/plugin/copilot-session-tracker.ts`

A singleton class that manages session tracking state.

**Responsibilities:**
- Track which session trees have completed their first call
- Traverse session hierarchy to find root session
- Determine if current call should be "user" or "agent" initiated
- Provide reset functionality

**Key Methods:**
- `getSessionInitiator(sessionID: string): Promise<"user" | "agent">`
- `resetSession(sessionID: string): Promise<void>`

#### 2. Model Fetch Wrapper

**Location:** `src/plugin/copilot.ts` (auth.loader function)

Wrap the provider's fetch handler to inject session context via closure.

**Implementation:**
- Capture `sessionID` in closure
- Call tracker to get initiator value
- Pass via `X-Copilot-Initiator-Override` header
- Original fetch handler reads this header

#### 3. Session Database Query

**Purpose:** Find root session ID by traversing `parent_id` chain

**Query:**
```sql
SELECT id, parent_id FROM session WHERE id = ?
```
Repeatedly follow `parent_id` until null to find root.

### Data Flow

```
┌─────────────────────────────────────────────────────────────┐
│ User sends message in session "abc-123"                    │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Model's fetch wrapper (closure captures sessionID)          │
│ → tracker.getSessionInitiator("abc-123")                   │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ CopilotSessionTracker                                      │
│ → Query session table for "abc-123"                        │
│ → parent_id = null → root is "abc-123"                    │
│ → Check: Is "abc-123" in #firstCallComplete?              │
│ → No → Add to Set, return "user"                          │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Wrapped fetch adds:                                        │
│ X-Copilot-Initiator-Override: user                        │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Original fetch handler reads override header                 │
│ Sets: x-initiator: user                                   │
└─────────────────────────────────────────────────────────────┘

───────────────────────────────────────────────────────────────

┌─────────────────────────────────────────────────────────────┐
│ Tool result triggers subagent call in session "def-456"     │
│ (parent_id = "abc-123")                                   │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ CopilotSessionTracker                                      │
│ → Query session table for "def-456"                        │
│ → parent_id = "abc-123"                                    │
│ → Query for "abc-123"                                      │
│ → parent_id = null → root is "abc-123"                     │
│ → Check: Is "abc-123" in #firstCallComplete?               │
│ → Yes → return "agent"                                     │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Wrapped fetch adds:                                        │
│ X-Copilot-Initiator-Override: agent                       │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Original fetch handler reads override header                 │
│ Sets: x-initiator: agent                                  │
└─────────────────────────────────────────────────────────────┘
```

## Implementation Details

### Session Tracker Class

```typescript
class CopilotSessionTracker {
  #firstCallComplete = new Set<string>()

  async #getRootSessionID(sessionID: string, db?: Database): Promise<string> {
    // Need access to database to query session table
    // Will require dependency injection or SDK session access
  }

  async getSessionInitiator(sessionID: string): Promise<"user" | "agent"> {
    const rootID = await this.#getRootSessionID(sessionID)
    if (this.#firstCallComplete.has(rootID)) {
      return "agent"
    }
    this.#firstCallComplete.add(rootID)
    return "user"
  }

  async resetSession(sessionID: string): Promise<void> {
    const rootID = await this.#getRootSessionID(sessionID)
    this.#firstCallComplete.delete(rootID)
  }
}
```

### Fetch Wrapper Integration

The fetch wrapper needs to be created where we have access to both:
- The auth provider's fetch function
- The sessionID

This likely happens in the auth.loader closure or when the model is instantiated.

### Override Header

Using `X-Copilot-Initiator-Override` allows the fetch wrapper to communicate with the original fetch handler without modifying the fetch signature.

## Testing Strategy

### Unit Tests

1. **`#getRootSessionID`**
   - Returns sessionID if no parent
   - Follows single parent link
   - Follows multi-level parent chain

2. **`getSessionInitiator`**
   - Returns "user" on first call for root session
   - Returns "agent" on subsequent calls for same root
   - Returns "agent" for subagent after parent's first call
   - Independent tracking for different session trees

3. **`resetSession`**
   - Clears tracking state
   - Next call after reset returns "user"

### Integration Tests

1. **Fetch wrapper**
   - Correctly passes sessionID to tracker
   - Injects override header
   - Preserves original headers

2. **End-to-end**
   - Mock database with session hierarchy
   - Verify x-initiator header values across multiple requests

## Open Questions

1. **Database Access:** How should the tracker access the session database?
   - Option A: Pass database connection via dependency injection
   - Option B: Use SDK's session.get() method (already used in copilot.ts:312)
   - Option C: Pass session lookup function as dependency

2. **Fetch Wrapper Location:** Where exactly should we wrap the fetch function?
   - Option A: In auth.loader after creating fetch handler
   - Option B: When creating the provider model
   - Option C: In a separate provider factory

## Alternatives Considered

### Alternative 1: Store tracking in session metadata

Instead of in-memory Set, store first-call state in the session table.

**Pros:** Persists across restarts
**Cons:** Requires database migration, more complex, overkill for this use case

**Decision:** Rejected - user chose in-memory storage

### Alternative 2: Track per-session instead of per-tree

Each session (including subagents) gets its own first call.

**Pros:** Simpler, no tree traversal
**Cons:** More quota usage, doesn't match user's mental model

**Decision:** Rejected - user chose tree-based tracking

### Alternative 3: Modify fetch signature

Add sessionID as third parameter to fetch function.

**Pros:** Clean, explicit
**Cons:** Breaks Fetch API standard, incompatible with AI SDK

**Decision:** Rejected - technical constraint

## Migration Plan

1. Create tracker module with tests
2. Add fetch wrapper to copilot.ts
3. Update fetch handler to read override header
4. Add reset hook (optional)
5. Integration tests
6. Documentation updates

## Success Criteria

- [ ] First call in session tree sets `x-initiator: user`
- [ ] All subsequent calls in tree set `x-initiator: agent`
- [ ] Subagents share parent's tracking state
- [ ] Reset clears tracking for entire tree
- [ ] Only applies to github-copilot provider
- [ ] All tests passing
- [ ] No performance regression (session query cached or fast)

## References

- Original implementation plan provided by user
- GitHub Copilot X-Initiator header documentation (unocumented API feature)
- Existing copilot plugin: `src/plugin/copilot.ts`
- Session schema: `src/session/session.sql.ts`
