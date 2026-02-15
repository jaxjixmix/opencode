# Task 5: Integrate Tracker into Copilot Plugin Auth - Quick Reference

## What Was Done

Integrated the CopilotSessionTracker singleton into the CopilotAuthPlugin by creating a database adapter.

## Key Changes

### File: `packages/opencode/src/plugin/copilot.ts`

```typescript
// Import at top of file
import { setGlobalDatabase, copilotSessionTracker } from "./copilot-session-tracker.js"

// In CopilotAuthPlugin function
export async function CopilotAuthPlugin(input: PluginInput): Promise<Hooks> {
  const sdk = input.client

  // NEW: Database adapter
  const db = {
    session: {
      findFirst: async (args: { where: { id: string } }) => {
        const session = await sdk.session.get({
          path: { id: args.where.id },
          query: { directory: input.directory },
          throwOnError: false,
        })

        if (!session?.data) {
          return null
        }

        return {
          id: session.data.id,
          parent_id: session.data.parentID ?? null,
        }
      },
    },
  }

  // NEW: Initialize singleton
  setGlobalDatabase(db)

  return {
    // ... existing auth hooks
  }
}
```

## How It Works

```
SDK (session.get) → Adapter (findFirst) → Tracker (singleton)
```

1. **SDK:** `sdk.session.get({ path: { id }, query, throwOnError })`
2. **Adapter:** Transforms to `findFirst({ where: { id } })`
3. **Tracker:** Uses adapter to traverse session hierarchy

## Data Transformation

| SDK Response | Adapter Output |
|---------------|-----------------|
| `session.data.id` | `return.id` |
| `session.data.parentID` | `return.parent_id` |
| `null` (not found) | `null` |

## Integration Points

**Input:** `input.client` (SDK with session API)
**Output:** Initialized `copilotSessionTracker` singleton
**Used By:** Fetch handler (will be added in Task 6)

## Testing

**File:** `packages/opencode/test/plugin/copilot.test.ts`

Three test cases:
1. Database initialization doesn't break plugin
2. Adapter correctly calls SDK API
3. Null sessions are handled gracefully

Run tests:
```bash
cd packages/opencode
bun test test/plugin/copilot.test.ts
```

## Next Steps

**Task 6:** Create fetch wrapper to inject session context
- Use `copilotSessionTracker.getSessionInitiator(sessionID)`
- Add X-Session-ID header in chat.headers hook
- Read header in fetch handler
- Set x-initiator based on tracker result

## Verification

To verify Task 5 is working:

1. Check that plugin loads without errors
2. Look for database initialization in logs (if you add them)
3. In future tasks, verify tracker can query sessions

## Files Modified

- ✅ `packages/opencode/src/plugin/copilot.ts` (+32 lines)
- ✅ `packages/opencode/test/plugin/copilot.test.ts` (new file)

## Commit

```
bd9bf5fbd feat: initialize CopilotSessionTracker database in copilot plugin
```

## Status

✅ **COMPLETE** - Ready for Task 6
