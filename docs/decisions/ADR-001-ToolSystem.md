# ADR-001

## Title

Tool-based Editor Architecture

## Status

Accepted

## Context

WorkspaceView had too many responsibilities.

## Decision

Introduce ToolManager and Tool interface.

## Consequences

Cleaner interaction model.

Future tools can be added without modifying WorkspaceView.