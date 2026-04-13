# Assignment Answers

## 1. What did you like about the task and what did you not like? Can it be improved?

I liked that the task was based on a realistic event-driven problem and not just a detached coding exercise. It gave enough room to show how I think about boundaries in the code: stream handling, projection logic, and persistence. I also liked that it was small enough to finish in a reasonable time, but still close to something that could exist in a real system.

What I liked a bit less is that some of the operational assumptions were left open. In event-driven systems, details like duplicate delivery, retries, missing events, or out-of-order processing matter quite a lot. The task is still totally doable without that, but those assumptions influence what "correct" really means.

If I were to improve it, I would keep the scope exactly the same and just add a short section with those assumptions. That would make the task clearer without making it any bigger.

## 2. If `UserLimit` entries were stored in a database to serve front-end reads, which database would I suggest and why? What sub-tasks would be necessary?

I would probably go with **DynamoDB**.

The main reason is that this looks like a read-model/projection use case in an AWS-native system, with Kinesis already in the picture. DynamoDB fits that quite naturally. If the main goal is to serve data back to the UI, low-latency key-based reads and simple upserts are usually more important than relational joins.

A reasonable access pattern would be something like:

- Partition key: `USER#<userId>`
- Sort key: `LIMIT#<brandId>#<type>#<period>#<userLimitId>`

That would make the common read path very straightforward: fetch limits for a given user, and then optionally filter further by brand, type, or period depending on product needs.

The main sub-tasks I would expect are:

1. Define the read access patterns and the API contract first.
2. Design the DynamoDB keys and decide whether any GSIs are needed.
3. Implement a DynamoDB repository adapter for the projection.
4. Decide how replay/idempotency should work for rebuilding the read model safely.
5. Add observability around the consumer: logs, metrics, alarms, failure handling.
6. Add a replay or backfill mechanism for rebuilding projections from historical events.
7. Add integration tests around the repository and the Kinesis consumer flow.
8. Add IaC, IAM permissions, and deployment changes.

I would not start with a relational database unless there was a clear requirement for more relational reporting or joins. For this kind of per-user projection, DynamoDB feels like the more natural choice.

## 3. What API would I suggest to return the data to the front-end for a user? What would be the API signature?

I would expose a dedicated read API backed only by the projection store. For this case I would optimize for the front-end use case directly: fetch the current limits for a given user in a given brand.

Example REST endpoint:

```http
GET /v1/brands/{brandId}/users/{userId}/limits
```

Optional query parameters:

```http
GET /v1/brands/{brandId}/users/{userId}/limits?status=ACTIVE&type=DEPOSIT
```

Example response:

```json
{
  "items": [
    {
      "userLimitId": "LKMgxoE0yFgH6F6iShEu",
      "userId": "VijPYTEOgK7dxLs5fBjJ",
      "brandId": "000000000000000000000001",
      "type": "DEPOSIT",
      "period": "DAY",
      "status": "ACTIVE",
      "currencyCode": "SEK",
      "value": "10000",
      "progress": "0",
      "activeFrom": 1647946090592,
      "nextResetTime": 1650710890592
    }
  ]
}
```

I would keep this endpoint read-only and serve it from the projection store only. That keeps the write side and the read side clearly separated, which is usually a good thing in an event-driven system.

If the product already uses GraphQL, this could also be exposed as:

```graphql
userLimits(userId: ID!, brandId: ID!, status: LimitStatus, type: LimitType): [UserLimit!]!
```

But unless the wider platform already leans toward GraphQL, I would start with REST. For a relatively small read model like this, it keeps the contract simple and easy to reason about.

## 4. How did/could I implement it so it is possible to re-use for other similar use cases?

I approached it more as a reusable projection pattern than as a one-off Lambda handler.

The main split is:

- typed event parsing
- a repository abstraction
- a projector that applies business rules to the read model
- a thin Kinesis/Lambda adapter at the edge

That structure is reusable for other similar cases where a read model is built from events, for example wallet balances, bonus state, user tiers, or compliance flags.

If this pattern was used more broadly in the codebase, the next step would be to extract a bit more shared infrastructure around it, for example common replay support, idempotency guards, or database adapters. I would not do that too early though. For this assignment I wanted to keep the code small and explicit, while still shaping it in a way that could grow into something reusable later.

That is also why the Kinesis handler is intentionally thin. The part that is actually worth reusing is not the Lambda wrapper itself, but the projection flow around it.
