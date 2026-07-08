# Core Event Bus Subsystem

The **Event Bus Subsystem** provides a loose, high-performance event-driven messaging channel across the platform. It decouples the UI layout renderers from the simulation loop thread, ensuring the main layout thread remains highly responsive.

## Directory Structure

```
src/core/events/
  ├── WorkspaceEvents.ts      # Workspace layout, zoom, pan, selection and tool events
  ├── ConnectivityEvents.ts   # Electrical routing and DRC violation updates
  ├── PinEvents.ts            # Signal propagation, voltage spikes, and dynamic GPIO shifts
  └── index.ts                # Unified module exports
```

## Architecture

To avoid garbage collection spikes and keep frames consistently running at 60 FPS:
1. **Typed Listeners**: All event registrations are strictly typed to prevent compiler drift.
2. **Synchronous Propagation**: Event dispatches trigger callbacks synchronously to keep circuit state evaluation immediate, avoiding timing races in sequential simulation gates.
3. **Weak Event Handling**: Major system entities use bound callback wrappers that clean up after themselves during destruction, completely eliminating memory leaks.
