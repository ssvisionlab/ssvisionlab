# Scheduler

The scheduler is a thread-safe, concurrent job execution queue that manages tasks with a configurable concurrency limit. It supports queueing, cancellation, and status tracking.

## Features

- **Concurrent Execution**: Runs a configurable number of jobs in parallel.
- **Queueing**: Automatically queues tasks when the concurrency limit is reached.
- **Cancellation**: Supports cancellation of both queued and running tasks.
- **Status Tracking**: Provides visibility into the status of each job (`queued`, `running`, `completed`, `failed`, `cancelled`).

## How to Use

### Initialization

Create a new scheduler with a specified concurrency limit.

```go
import "ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"

// Create a scheduler that runs up to 10 jobs concurrently
s := scheduler.New(10)
```

### Defining a Task

A `Task` is a unit of work. It requires a `Job` entity, a `Run` function, and a `context.Context` for cancellation.

```go
import (
    "context"
    "time"
    "ssvisionlab/engineering-kernel/internal/domain/entities"
)

job := &entities.Job{ID: "my-unique-job-id"}
ctx, cancel := context.WithCancel(context.Background())

task := &scheduler.Task{
    Job:    job,
    Ctx:    ctx,
    Cancel: cancel,
    Run: func(ctx context.Context) error {
        // Your job logic here
        select {
        case <-time.After(5 * time.Second):
            // Work completed
            return nil
        case <-ctx.Done():
            // Work was cancelled
            return ctx.Err()
        }
    },
}
```

### Submitting a Task

Submit a task to the scheduler for execution. It will be queued and run as soon as a worker is available.

```go
s.Submit(task)
```

### Checking Job Status

You can check the status of any job that is currently active (running or queued).

```go
status, exists := s.GetStatus("my-unique-job-id")
if exists {
    fmt.Printf("Job status: %s\n", status)
}
```

### Listing All Jobs

Retrieve a list of all jobs currently managed by the scheduler.

```go
jobs := s.List()
for _, job := range jobs {
    fmt.Printf("Job ID: %s, Status: %s\n", job.ID, job.Status)
}
```

### Cancelling a Job

You can cancel a job whether it is queued or already running.

```go
wasCancelled := s.Cancel("my-unique-job-id")
if wasCancelled {
    fmt.Println("Job was successfully cancelled.")
}
```
