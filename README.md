# TMA Backend Developer Assignment

## Overview

I implemented the task as a small read-model projection fed by Kinesis events.

The main design goal was to keep the solution simple:

- a thin Kinesis adapter
- a small projector with the update rules
- a repository interface with an in-memory implementation for the assignment

## Project Structure

- `user-limit.ts` contains the provided `UserLimit` contract and limit enums.
- `events.ts` contains the event contracts and lightweight runtime validation.
- `user-limit-projector.ts` contains the projection logic.
- `user-limit-repository.ts` contains the repository abstraction and in-memory adapter.
- `kinesis-handler.ts` contains the Kinesis/Lambda adapter.
- `demo.ts` replays the provided `events.json`.
- `ASSIGNMENT_ANSWERS.md` contains my written answers to the additional questions.
- `*.test.ts` cover both the projector and the Lambda boundary.

## How To Run

```bash
npm install
npm test
npm run demo
```

## Event Handling Rules

- `USER_LIMIT_CREATED` creates a new `UserLimit` projection with `progress = "0"`.
- `USER_LIMIT_PROGRESS_CHANGED` updates `progress` and `nextResetTime`.
- `USER_LIMIT_RESET` resets `progress` to `"0"` and updates `nextResetTime`.

## Design Notes

### 1. Projection logic is separate from the stream adapter

The Kinesis handler only decodes records, validates the relevant payloads, and delegates
to the projector. The state transition rules stay in one place and are easy to test without
the Lambda runtime.

### 2. `progress` is derived from the event payload

When `remainingAmount` is present, I use it as the most direct source for the next
projection state:

```text
progress = value - remainingAmount
```

If `remainingAmount` is not present, the projector falls back to:

```text
previousProgress + amount
```

I kept that logic small and explicit because the assignment is mainly about building and
updating the read model, not about designing a full event-processing framework.

### 3. Minimal stream-safety guards

I added a few lightweight guards that improve behavior on a real stream without turning
the assignment into a larger event-processing system:

- duplicate `USER_LIMIT_CREATED` events are ignored once the projection already exists
- stale `USER_LIMIT_PROGRESS_CHANGED` events are ignored when `previousProgress`
  no longer matches the current projection
- malformed irrelevant events are skipped before payload validation

That keeps the code small, but avoids a few easy failure modes of Kinesis-driven consumers.

## Assumptions and Simplifications

- I assumed `USER_LIMIT_RESET` should not create a new entity if `USER_LIMIT_CREATED`
  was never seen for that `userLimitId`.
- I assumed the input stream is processed in the order it is received.
- I added small defensive guards for duplicate and stale events, but I did not implement
  a full idempotency store or replay checkpoint mechanism.
- For relevant event types, malformed payloads fail fast instead of being skipped silently.
- I did not add deployment or infrastructure code because the assignment explicitly says
  that a code sample is sufficient.
