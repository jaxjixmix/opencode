# Changelog

All notable changes to OpenCode will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.0] - 2026-02-15

### Enhanced

- **GitHub Copilot**: Added session-based premium request tracking. Only the first request in a conversation tree (main session + all subagents) consumes quota. Subsequent requests are marked as agent-initiated and exempt from premium request counting.
  - Implements `CopilotSessionTracker` class with root session traversal
  - Tracks first-call state per session tree using in-memory Set
  - Integrates with copilot plugin via `X-Session-ID` header injection
  - Adds `session.reset` hook for manual tracking state reset
  - Preserves existing subagent detection behavior
  - Reduces quota consumption for multi-turn conversations with tools

### Technical Details

- Added `CopilotSessionTracker` singleton with lazy database injection
- Modified `copilot.ts` auth loader to use session tracker for `x-initiator` header
- Added comprehensive unit and integration tests
- All changes are backward compatible with existing GitHub Copilot integration

## [1.2.4] - Previous Release

- See git history for changes prior to v1.3.0
