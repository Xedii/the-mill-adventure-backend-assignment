import test from 'node:test';
import assert from 'node:assert/strict';

import type { KinesisStreamEvent } from 'aws-lambda';

import { handleUserLimitKinesisEvent } from './kinesis-handler.js';
import { LimitPeriod, LimitStatus, LimitType } from './user-limit.js';
import { InMemoryUserLimitRepository } from './user-limit-repository.js';

function encodeKinesisRecord(payload: unknown) {
  return {
    eventID: 'event-1',
    eventName: 'aws:kinesis:record',
    eventSource: 'aws:kinesis',
    eventVersion: '1.0',
    eventSourceARN: 'arn:aws:kinesis:eu-west-1:123456789012:stream/user-limit-events',
    invokeIdentityArn: 'arn:aws:iam::123456789012:role/example',
    awsRegion: 'eu-west-1',
    kinesis: {
      approximateArrivalTimestamp: 1,
      data: Buffer.from(JSON.stringify(payload), 'utf8').toString('base64'),
      kinesisSchemaVersion: '1.0',
      partitionKey: 'user-1',
      sequenceNumber: '1',
    },
  };
}

function buildEvent(payloads: unknown[]): KinesisStreamEvent {
  return {
    Records: payloads.map((payload) => encodeKinesisRecord(payload)),
  };
}

test('projects relevant events from a Kinesis batch', async () => {
  const repository = new InMemoryUserLimitRepository();

  await handleUserLimitKinesisEvent(
    buildEvent([
      {
        type: 'IRRELEVANT_EVENT',
        eventId: 'ignored',
        createdAt: 1,
        payload: {},
      },
      {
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
      },
    ]),
    { repository },
  );

  const [userLimit] = await repository.list();

  assert.ok(userLimit);
  assert.equal(userLimit.userLimitId, 'limit-1');
});

test('throws on malformed relevant events', async () => {
  const repository = new InMemoryUserLimitRepository();

  await assert.rejects(
    handleUserLimitKinesisEvent(
      buildEvent([
        {
          aggregateId: 'user-1',
          context: {},
          createdAt: 1,
          eventId: 'event-created',
          payload: {
            brandId: 'brand-1',
          },
          sequenceNumber: 1,
          source: 'limitUser',
          type: 'USER_LIMIT_CREATED',
        },
      ]),
      { repository },
    ),
    /USER_LIMIT_CREATED payload is invalid/,
  );
});

test('ignores malformed irrelevant events', async () => {
  const repository = new InMemoryUserLimitRepository();

  await handleUserLimitKinesisEvent(
    buildEvent([
      {
        type: 'IRRELEVANT_EVENT',
      },
      {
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
      },
    ]),
    { repository },
  );

  const [userLimit] = await repository.list();

  assert.ok(userLimit);
  assert.equal(userLimit.userLimitId, 'limit-1');
});
