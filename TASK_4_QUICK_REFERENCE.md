# CopilotSessionTracker Singleton - Quick Reference

## Import Statement
```typescript
import { copilotSessionTracker, setGlobalDatabase } from "./copilot-session-tracker.js"
```

## Initialization (One-time, in plugin)
```typescript
// Wrap SDK session API to match our interface
const db = {
  session: {
    findFirst: async ({ where }) => {
      const result = await sdk.session.get({
        path: { id: where.id },
        query: { directory: input.directory },
      })
      return {
        id: result.data.id,
        parent_id: result.data.parentID,
      }
    },
  },
}

// Initialize the singleton
setGlobalDatabase(db)
```

## Usage

### Get Session Initiator
```typescript
const initiator = await copilotSessionTracker.getSessionInitiator("session-id")
// Returns: "user" | "agent"

// "user" = First call in session tree (consumes quota)
// "agent" = Subsequent call (does not consume quota)
```

### Reset Session Tracking
```typescript
await copilotSessionTracker.resetSession("session-id")
// Next call will return "user" again
```

## Behavior

### Session Tree Tracking
```
Session A (root) - First call: "user"
  ├── Session B (child) - Call: "agent"
  └── Session C (child) - Call: "agent"
```

After reset:
```
Session A (root) - Call: "user" (reset)
  ├── Session B (child) - Call: "user" (reset)
  └── Session C (child) - Call: "user" (reset)
```

### Error Handling

### Uninitialized Database
```typescript
// Error if setGlobalDatabase() not called:
await copilotSessionTracker.getSessionInitiator("id")
// Throws: "Database not initialized. Call setGlobalDatabase first."
```

### Session Not Found
```typescript
// Error if session doesn't exist in database:
await copilotSessionTracker.getSessionInitiator("nonexistent")
// Throws: "Session not found: nonexistent"
```

## Testing

### Mock Database for Tests
```typescript
import { copilotSessionTracker, setGlobalDatabase } from "./copilot-session-tracker.js"

const mockDB = {
  session: {
    findFirst: async ({ where }) => ({
      id: where.id,
      parent_id: null,
    }),
  },
}

setGlobalDatabase(mockDB)

const result = await copilotSessionTracker.getSessionInitiator("test-id")
expect(result).toBe("user")
```

### Reset Between Tests
```typescript
// Option 1: Reset via resetSession()
await copilotSessionTracker.resetSession("session-id")

// Option 2: Set to null to force re-initialization
setGlobalDatabase(null)
setGlobalDatabase(newMockDB)
```

## Technical Details

### State Storage
- **Location:** Private field `#firstCallComplete` in singleton
- **Type:** `Set<string>` (stores root session IDs)
- **Lifetime:** Application runtime (resets on restart)
- **Scope:** Global singleton (shared across all imports)

### Database Access
- **Pattern:** Lazy initialization
- **Method:** Wrapper function checks `globalDbInstance`
- **Error:** Throws if `globalDbInstance` is `null`

### Thread Safety
- JavaScript is single-threaded
- No synchronization needed
- If worker threads are added, `#firstCallComplete` would need mutex

## Common Patterns

### Pattern 1: Check Before Use
```typescript
let initiator: "user" | "agent"
try {
  initiator = await copilotSessionTracker.getSessionInitiator(sessionID)
} catch (error) {
  if (error.message.includes("not initialized")) {
    // Handle gracefully
    initiator = "user" // default
  } else {
    throw error // re-throw unexpected errors
  }
}
```

### Pattern 2: With Fallback
```typescript
const initiator = await copilotSessionTracker
  .getSessionInitiator(sessionID)
  .catch(() => "user") // default on any error
```

### Pattern 3: Initialize Once
```typescript
// In plugin entry point
let initialized = false

export async function CopilotAuthPlugin(input) {
  if (!initialized) {
    setGlobalDatabase(createDBWrapper(input.client))
    initialized = true
  }
  // ... rest of plugin
}
```

## Migration from Direct Instance

### Before (Task 1-3)
```typescript
// Create instance
const tracker = new CopilotSessionTracker({ db })

// Use instance
const result = await tracker.getSessionInitiator(id)
```

### After (Task 4+)
```typescript
// Initialize once (in plugin)
setGlobalDatabase(db)

// Import and use anywhere
import { copilotSessionTracker } from "./copilot-session-tracker.js"
const result = await copilotSessionTracker.getSessionInitiator(id)
```

## Performance Considerations

### Memory Usage
- **Singleton:** One instance, one Set
- **Cost:** O(n) where n = number of session trees
- **Typical:** < 100 entries for normal usage
- **Impact:** Negligible

### Database Calls
- **Per call:** O(h) where h = tree height (usually 1-3)
- **Caching:** First call per tree requires DB lookup
- **Subsequent:** No DB calls (Set.has() is O(1))

### Optimization Opportunities
1. Cache session → root mapping (reduces DB calls)
2. Batch root ID lookups (if multiple sessions)
3. Periodic Set cleanup (remove old entries)

## Debugging

### Enable Logging (Future)
```typescript
// Add to copilot-session-tracker.ts:
const log = new Log("copilot-session-tracker")

async getSessionInitiator(sessionID: string): Promise<"user" | "agent"> {
  const rootID = await this.#getRootSessionID(sessionID)

  if (this.#firstCallComplete.has(rootID)) {
    log.debug(`subsequent call: ${sessionID} -> agent`)
    return "agent"
  }

  this.#firstCallComplete.add(rootID)
  log.debug(`first call: ${sessionID} -> user`)
  return "user"
}
```

### Inspection
```typescript
// Check tracking state (for debugging)
// @ts-ignore
const trackedCount = copilotSessionTracker.#firstCallComplete.size
console.log(`Tracking ${trackedCount} session trees`)
```

## See Also

- **Task 4 Implementation Summary:** TASK_4_IMPLEMENTATION_SUMMARY.md
- **Task 4 Architecture:** TASK_4_ARCHITECTURE.md
- **Task 4 Validation:** TASK_4_VALIDATION.md
- **Original Plan:** docs/plans/2026-02-15-copilot-x-initiator-session-tracker-implementation.md
