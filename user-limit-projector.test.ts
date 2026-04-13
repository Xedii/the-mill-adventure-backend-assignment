import test from 'node:test';
import assert from 'node:assert/strict';

import type {
  UserLimitCreatedEvent,
  UserLimitProgressChangedEvent,
  UserLimitResetEvent,
} from './events.js';
import { LimitPeriod, LimitStatus, LimitType } from './user-limit.js';
import { InMemoryUserLimitRepository } from './user-limit-repository.js';
import { UserLimitProjector } from './user-limit-projector.js';

function buildCreatedEvent(): UserLimitCreatedEvent {
  return {
    aggregateId: 'user-1',
    context: {},
    createdAt: 1,
    eventId: 'event-created',
    payload: {
      activeFrom: 1,
      brandId: 'brand-1',
      currencyCode: 'SEK',
      nextResetTime: 10,
      period: LimitPeriod.DAY,
      status: LimitStatus.ACTIVE,
      type: LimitType.DEPOSIT,
      userId: 'user-1',
      userLimitId: 'limit-1',
      value: '1000',
    },
    sequenceNumber: 1,
    source: 'limitUser',
    type: 'USER_LIMIT_CREATED',
  };
}

function buildProgressChangedEvent(): UserLimitProgressChangedEvent {
  return {
    aggregateId: 'user-1',
    context: {},
    createdAt: 2,
    eventId: 'event-progress',
    payload: {
      amount: '200.50',
      brandId: 'brand-1',
      currencyCode: 'SEK',
      nextResetTime: 11,
      previousProgress: '0',
      remainingAmount: '799.5',
      userId: 'user-1',
      userLimitId: 'limit-1',
    },
    sequenceNumber: 2,
    source: 'limitUser',
    type: 'USER_LIMIT_PROGRESS_CHANGED',
  };
}

function buildResetEvent(): UserLimitResetEvent {
  return {
    aggregateId: 'user-1',
    context: {},
    createdAt: 3,
    eventId: 'event-reset',
    payload: {
      brandId: 'brand-1',
      currencyCode: 'SEK',
      nextResetTime: 12,
      period: LimitPeriod.DAY,
      resetAmount: '200.50',
      type: LimitType.DEPOSIT,
      userId: 'user-1',
      userLimitId: 'limit-1',
    },
    sequenceNumber: 3,
    source: 'limitUser',
    type: 'USER_LIMIT_RESET',
  };
}

test('creates, updates and resets a limit projection', async () => {
  const repository = new InMemoryUserLimitRepository();
  const projector = new UserLimitProjector(repository);

  await projector.project(buildCreatedEvent());
  await projector.project(buildProgressChangedEvent());
  await projector.project(buildResetEvent());

  const [userLimit] = await repository.list();

  assert.ok(userLimit);
  assert.equal(userLimit.progress, '0');
  assert.equal(userLimit.nextResetTime, 12);
});

test('derives progress from remainingAmount when it is present', async () => {
  const repository = new InMemoryUserLimitRepository();
  const projector = new UserLimitProjector(repository);

  await projector.project(buildCreatedEvent());
  await projector.project(buildProgressChangedEvent());

  const [userLimit] = await repository.list();

  assert.ok(userLimit);
  assert.equal(userLimit.progress, '200.5');
});

test('ignores reset events for unknown limits', async () => {
  const repository = new InMemoryUserLimitRepository();
  const projector = new UserLimitProjector(repository);

  const result = await projector.project(buildResetEvent());

  assert.equal(result.action, 'ignored');
  assert.equal(result.reason, 'reset event received before create');
  assert.deepEqual(await repository.list(), []);
});

test('ignores duplicate create events once the limit already exists', async () => {
  const repository = new InMemoryUserLimitRepository();
  const projector = new UserLimitProjector(repository);

  await projector.project(buildCreatedEvent());
  await projector.project(buildProgressChangedEvent());

  const result = await projector.project({
    ...buildCreatedEvent(),
    eventId: 'event-created-duplicate',
    sequenceNumber: 99,
  });

  const [userLimit] = await repository.list();

  assert.equal(result.action, 'ignored');
  assert.equal(result.reason, 'limit already exists');
  assert.ok(userLimit);
  assert.equal(userLimit.progress, '200.5');
});

test('ignores stale progress events when previousProgress no longer matches', async () => {
  const repository = new InMemoryUserLimitRepository();
  const projector = new UserLimitProjector(repository);

  await projector.project(buildCreatedEvent());
  await projector.project(buildProgressChangedEvent());

  const result = await projector.project({
    ...buildProgressChangedEvent(),
    eventId: 'event-progress-stale',
    payload: {
      amount: '50',
      brandId: 'brand-1',
      currencyCode: 'SEK',
      nextResetTime: 11,
      previousProgress: '0',
      userId: 'user-1',
      userLimitId: 'limit-1',
    },
    sequenceNumber: 3,
  });

  const [userLimit] = await repository.list();

  assert.equal(result.action, 'ignored');
  assert.equal(result.reason, 'stale progress event');
  assert.ok(userLimit);
  assert.equal(userLimit.progress, '200.5');
});
