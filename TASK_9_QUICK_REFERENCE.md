# Task 9: Logging Quick Reference

## Enabling Logs

### Debug Level (Most Verbose)
```bash
export LOG_LEVEL=DEBUG
bun test packages/opencode/test/plugin/copilot-session-tracker.test.ts
```

### Info Level (Default)
```bash
export LOG_LEVEL=INFO
bun test packages/opencode/test/plugin/copilot-session-tracker.test.ts
```

## Log Locations

### Session Traversal (getRootSessionID)
- **DEBUG**: Fetching session from database
- **DEBUG**: Session fetched successfully
- **ERROR**: Session not found in database
- **DEBUG**: Reached root session
- **DEBUG**: Traversing to parent session

### Initiator Detection (getSessionInitiator)
- **DEBUG**: Getting session initiator
- **DEBUG**: Root session ID resolved
- **DEBUG**: Returning agent initiator (first call already completed)
- **DEBUG**: Marking first call for root session

### Session Reset (resetSession)
- **DEBUG**: Resetting session
- **INFO**: Session reset complete

### Database Operations (Singleton)
- **INFO**: Global database initialized
- **ERROR**: Database not initialized

## Common Debugging Scenarios

### Scenario 1: Session Not Found
**Log Pattern**:
```
ERROR ... Session not found in database sessionID=xyz depth=0
```
**Meaning**: The session ID doesn't exist in the database
**Action**: Verify session ID is correct

### Scenario 2: Deep Session Hierarchy
**Log Pattern**:
```
DEBUG ... Traversing to parent session depth=5
DEBUG ... Traversing to parent session depth=6
```
**Meaning**: Session hierarchy is very deep
**Action**: Check if this is expected behavior

### Scenario 3: Agent vs User Detection
**Log Pattern**:
```
DEBUG ... Returning agent initiator (first call already completed)
```
**Meaning**: This is a subagent call (not the first request)
**Action**: Normal operation, no action needed

### Scenario 4: Session Reset
**Log Pattern**:
```
INFO ... Session reset complete sessionID=abc-123 rootID=xyz-789 wasTracking=true
```
**Meaning**: Session was successfully reset
**Action**: Verify wasTracking state matches expectations

## Log Output Format

All logs follow this format:
```
LEVEL TIMESTAMP +DELTA service=SERVICE KEY1=value1 KEY2=value2 Message
```

**Example**:
```
DEBUG 2025-02-15T10:30:45 +0ms service=copilot-session-tracker sessionID=abc-123 depth=0 Fetching session from database
```

**Components**:
- `DEBUG`: Log level
- `2025-02-15T10:30:45`: ISO timestamp
- `+0ms`: Time delta since last log
- `service=copilot-session-tracker`: Service tag
- `sessionID=abc-123`: Context data
- `depth=0`: Traversal depth
- `Fetching session from database`: Descriptive message

## Validation Script

Run the validation script to test logging:
```bash
node validate_logging.ts
```

This will test:
- Session hierarchy traversal
- First call detection
- Subsequent call detection
- Session reset
- Error handling

## Performance Considerations

- Logs are only evaluated when log level permits
- DEBUG logs have minimal overhead when disabled
- No string formatting when logs are disabled
- Structured logging enables easy filtering

## Troubleshooting

### No logs appearing
1. Check LOG_LEVEL environment variable
2. Verify logging is imported correctly
3. Check if logs are being redirected elsewhere

### Too many logs
1. Set LOG_LEVEL=INFO for less verbosity
2. Set LOG_LEVEL=WARN for minimal output
3. Set LOG_LEVEL=ERROR for errors only

### Logs not helpful
1. Review what context is being logged
2. Consider adding additional debug points
3. Check if structured data format is clear

## Integration with Existing Code

The logging implementation follows the same pattern as:
- `src/storage/db.ts`
- `src/session/index.ts`
- `src/session/processor.ts`

All use `Log.create({ service: "service-name" })` pattern.

## Related Files

- Implementation: `packages/opencode/src/plugin/copilot-session-tracker.ts`
- Validation: `validate_logging.ts`
- Full Summary: `TASK_9_IMPLEMENTATION_SUMMARY.md`
- This Guide: `TASK_9_QUICK_REFERENCE.md`
