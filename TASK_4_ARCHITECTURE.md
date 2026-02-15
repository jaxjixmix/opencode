# Task 4 Architecture: Singleton Database Integration

## Singleton Pattern Flow

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         Module Load Time                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  copilot-session-tracker.ts                                            │
│                                                                       │
│  ┌─────────────────────────────────────────────────────────────┐         │
│  │ globalDbInstance = null                                    │         │
│  └─────────────────────────────────────────────────────────────┘         │
│                                                                       │
│  ┌─────────────────────────────────────────────────────────────┐         │
│  │ copilotSessionTracker = new CopilotSessionTracker({      │         │
│  │   db: {                                                    │         │
│  │     session: {                                               │         │
│  │       findFirst: async (args) => {                            │         │
│  │         // Wrapper checks if initialized                         │         │
│  │         if (!globalDbInstance) {                               │         │
│  │           throw Error("Not initialized")                       │         │
│  │         }                                                      │         │
│  │         // Delegate to real database                          │         │
│  │         return globalDbInstance.session.findFirst(args)          │         │
│  │       }                                                         │         │
│  │     }                                                            │
│  │   }                                                              │
│  │ })                                                                │
│  └─────────────────────────────────────────────────────────────┘         │
│                                                                       │
│  ┌─────────────────────────────────────────────────────────────┐         │
│  │ setGlobalDatabase(db)                                      │         │
│  │   globalDbInstance = db  // Initialize later                 │         │
│  └─────────────────────────────────────────────────────────────┘         │
│                                                                       │
└─────────────────────────────────────────────────────────────────────────────┘
                              │
                              │ Export
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      Other Modules Import                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  import { copilotSessionTracker } from "./copilot-session-tracker.js"   │
│                                                                       │
│  // Can use immediately, but will throw until initialized                │
│  const initiator = await copilotSessionTracker.getSessionInitiator(id)      │
│                                                                       │
└─────────────────────────────────────────────────────────────────────────────┘


┌─────────────────────────────────────────────────────────────────────────────┐
│                    Plugin Initialization Time                            │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  copilot.ts                                                           │
│                                                                       │
│  export async function CopilotAuthPlugin(input) {                       │
│    // SDK is now available                                            │
│    const sdk = input.client                                              │
│                                                                       │
│    // Create wrapper to adapt SDK API to our interface                    │
│    const dbWrapper = {                                                  │
│      session: {                                                         │
│        findFirst: async ({ where }) => {                                │
│          const session = await sdk.session.get({                          │
│            path: { id: where.id }                                       │
│          })                                                             │
│          return { id: session.id, parent_id: session.parentID }          │
│        }                                                               │
│      }                                                                 │
│    }                                                                   │
│                                                                       │
│    // Initialize singleton                                              │
│    setGlobalDatabase(dbWrapper)  // NOW globalDbInstance != null        │
│                                                                       │
│    // Singleton is ready to use!                                       │
│  }                                                                     │
│                                                                       │
└─────────────────────────────────────────────────────────────────────────────┘


┌─────────────────────────────────────────────────────────────────────────────┐
│                     Runtime Usage (After Init)                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  chat.headers hook                                                      │
│                                                                       │
│  // Import singleton (already initialized)                               │
│  const initiator = await copilotSessionTracker                             │
│    .getSessionInitiator(sessionID)                                       │
│                                                                       │
│  // Flow:                                                             │
│  // 1. Wrapper finds globalDbInstance != null                           │
│  // 2. Calls dbWrapper.session.findFirst()                              │
│  // 3. dbWrapper calls sdk.session.get()                              │
│  // 4. Result flows back through wrappers                               │
│  // 5. Singleton tracks state in #firstCallComplete                     │
│  // 6. Returns "user" or "agent"                                     │
│                                                                       │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Data Flow Diagram

```
┌──────────────────┐
│  Plugin Hook     │
│  (chat.headers)  │
└────────┬─────────┘
         │
         │ calls getSessionInitiator(sessionID)
         ▼
┌──────────────────────────────────────────┐
│  copilotSessionTracker Singleton        │
│  ┌────────────────────────────────┐    │
│  │ #firstCallComplete: Set        │    │
│  │   - "session-123"            │    │
│  │   - "session-456"            │    │
│  └────────────────────────────────┘    │
│                                      │
│  Method: getSessionInitiator()         │
│    1. Check #firstCallComplete       │
│    2. If not found:                 │
│       - Call #getRootSessionID()      │
│       - Add to Set                  │
│       - Return "user"               │
│    3. If found:                   │
│       - Return "agent"              │
└────────┬─────────────────────────────┘
         │
         │ needs to find root session
         ▼
┌──────────────────────────────────────────┐
│  Lazy Database Wrapper                │
│                                    │
│  findFirst({ where: { id } })       │
│    1. Check globalDbInstance        │
│    2. If null: throw Error        │
│    3. Delegate to real DB          │
└────────┬───────────────────────────┘
         │
         │ calls
         ▼
┌──────────────────────────────────────────┐
│  globalDbInstance                    │
│  (injected at plugin init)           │
│                                    │
│  This is the SDK session wrapper:     │
│  ┌──────────────────────────────┐    │
│  │ session: {                   │    │
│  │   findFirst: async () => {   │    │
│  │     // Calls SDK API          │    │
│  │     const result =           │    │
│  │       await sdk.session.get()  │    │
│  │     return {                 │    │
│  │       id: result.id,        │    │
│  │       parent_id:             │    │
│  │         result.parentID       │    │
│  │     }                       │    │
│  │   }                         │    │
│  │ }                            │    │
│  └──────────────────────────────┘    │
└────────┬───────────────────────────┘
         │
         │ queries
         ▼
┌──────────────────┐
│  SDK Session API │
│  .get()         │
└────────┬─────────┘
         │
         │ queries database
         ▼
┌──────────────────┐
│  Database       │
│  (SQLite)      │
└────────────────┘
```

## Key Benefits of This Architecture

1. **Separation of Concerns**
   - Tracker logic: CopilotSessionTracker class
   - Database access: Lazy wrapper + SDK adapter
   - Initialization: setGlobalDatabase()

2. **Testability**
   - Easy to inject mock database in tests
   - Singleton can be reset by re-importing
   - No global state pollution

3. **Flexibility**
   - Works with any database that implements the interface
   - SDK changes only affect the adapter layer
   - Tracker logic remains stable

4. **Error Handling**
   - Clear error message when used incorrectly
   - Fail-fast rather than silent failures
   - Easy to debug initialization issues

## Comparison: Before vs After

### Before (Task 1-3)
```
Test creates instance:
  const tracker = new CopilotSessionTracker({ db: mockDb })

✓ Easy to test
✗ Must pass instance around
✗ Multiple instances = multiple tracking states
✗ Hard to integrate into plugin hooks
```

### After (Task 4)
```
Import singleton:
  import { copilotSessionTracker } from "./copilot-session-tracker.js"

✓ Single source of truth
✓ Easy to import anywhere
✓ Consistent tracking state
✓ Ready for plugin integration
✓ Still testable via setGlobalDatabase()
```
