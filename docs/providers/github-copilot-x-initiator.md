# GitHub Copilot Premium Request Optimization

OpenCode automatically optimizes your GitHub Copilot premium quota usage by tracking the first request in each session tree and exempting subsequent requests from quota counting.

## How It Works

When using GitHub Copilot as your provider:

1. **First request** in a conversation (or conversation tree including subagents) is marked with `X-Initiator: user` and consumes 1 premium request
2. **All subsequent requests** (tool results, follow-ups, subagent invocations) are marked with `X-Initiator: agent` and do not consume quota
3. This means a typical chat session with multiple tool calls only consumes 1 premium request

## Session Trees

Subagent sessions share the tracking state of their parent. Only the first call anywhere in the tree (main session + all subagents) counts as a premium request.

**Example:**
- User sends message in session "abc-123" → consumes 1 premium request
- Tool triggers subagent in session "def-456" (parent: "abc-123") → no quota consumed
- Another tool triggers subagent "ghi-789" (parent: "abc-123") → no quota consumed

All three sessions share the same tracking state rooted at "abc-123".

## Manual Reset

To reset the tracking for a session (mark the next call as "user" again), use the session reset functionality:

```typescript
// Via the session reset hook
await sdk.session.reset({ sessionID: "abc-123" })
```

This clears the tracking state for the entire session tree, allowing the next request to consume quota again.

## Technical Details

This optimization uses the undocumented `X-Initiator` header that is widely adopted across Copilot integrations to distinguish user-initiated from agent/tool-initiated requests.

**Implementation:**
- `CopilotSessionTracker` class manages in-memory tracking state
- Uses `Set<string>` to store completed first-calls by root session ID
- Traverses session `parent_id` chain to find root session
- Injects session context via `X-Session-ID` header in chat.headers hook
- Reads override in fetch handler to set `x-initiator` header
- Falls back to request-based detection if session tracking fails

**Key Files:**
- `/packages/opencode/src/plugin/copilot-session-tracker.ts` - Core tracker implementation
- `/packages/opencode/src/plugin/copilot.ts` - Plugin integration
- `/packages/opencode/test/plugin/copilot-session-tracker.test.ts` - Unit tests
- `/packages/opencode/test/plugin/copilot-session-tracker.integration.test.ts` - Integration tests

## Benefits

- **Reduced quota consumption**: Multi-turn conversations with tools count as 1 request instead of N
- **Subagent optimization**: Parallel subagents don't multiply quota usage
- **Transparent**: Works automatically without user intervention
- **Backward compatible**: Preserves existing subagent detection behavior
