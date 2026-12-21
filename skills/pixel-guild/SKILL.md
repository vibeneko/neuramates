---
name: pixel-guild
description: Use when a coding task needs Pixel Guild to coordinate agents, record handoffs, inspect progress, or review an acceptance report on the shared pixel-town board.
---

# Pixel Guild

Use the Pixel Guild MCP server together with the host's native agent controls. The board records coordination state and messages. The host starts, stops, and steers agents.

## Start a task

1. Extract the user's goal, constraints, deliverables, and acceptance checks.
2. Inspect the host's real model and agent options before assigning work.
3. Call `swarm_start` with the task, available models, threads, and members.
4. Keep one thread per workstream. Give each member a clear deliverable and acceptance check.
5. Post a short brief to each member with `swarm_post` after the host has started that member.

## Track work

Use `swarm_status` for a compact snapshot and `swarm_wait` with its cursor for new events. Use `swarm_read` when the full message history is needed. Record meaningful transitions with `swarm_post` using `working`, `blocked`, `handoff`, and `report` events.

## Finish and verify

Ask each member for a concise report with files changed, checks run, and remaining risks. The coordinator validates the report against the original acceptance checks before posting `done`. Use `swarm_show` to open the interactive board and `swarm_list` to inspect related tasks.

## Tool names

The board keeps the stable Swarm MCP tool names for compatibility: `swarm_start`, `swarm_post`, `swarm_read`, `swarm_status`, `swarm_wait`, `swarm_show`, `swarm_list`, `swarm_add`, `swarm_steer`, and `swarm_cancel`.

Never place credentials, tokens, or private keys in board messages. If a login, two-step verification, captcha, or locked screen appears, hand control back to the user.
