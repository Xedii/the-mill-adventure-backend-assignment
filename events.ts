import type { LimitPeriod, LimitStatus, LimitType } from './user-limit.js';

interface EventEnvelope<TType extends string, TPayload> {
  aggregateId: string;
  context: Record<string, string>;
  createdAt: number;
  eventId: string;
  payload: TPayload;
  sequenceNumber: number;
  source: string;
  type: TType;
}

export interface UserLimitCreatedPayload {
  activeFrom: number;
  brandId: string;
  currencyCode: string;
  nextResetTime?: number;
  period: LimitPeriod;
  status: LimitStatus;
  type: LimitType;
  userId: string;
  userLimitId: string;
  value: string;
}

export interface UserLimitProgressChangedPayload {
  amount: string;
  brandId: string;
  currencyCode: string;
  nextResetTime?: number;
  previousProgress?: string;
  remainingAmount?: string;
  userId: string;
  userLimitId: string;
}

export interface UserLimitResetPayload {
  brandId: string;
  currencyCode: string;
  nextResetTime?: number;
  period: LimitPeriod;
  resetAmount?: string;
  resetPercentage?: string;
  type: LimitType;
  unusedAmount?: string;
  userId: string;
  userLimitId: string;
}

export type UserLimitCreatedEvent = EventEnvelope<'USER_LIMIT_CREATED', UserLimitCreatedPayload>;
export type UserLimitProgressChangedEvent = EventEnvelope<
  'USER_LIMIT_PROGRESS_CHANGED',
  UserLimitProgressChangedPayload
>;
export type UserLimitResetEvent = EventEnvelope<'USER_LIMIT_RESET', UserLimitResetPayload>;

export type UserLimitEvent =
  | UserLimitCreatedEvent
  | UserLimitProgressChangedEvent
  | UserLimitResetEvent;

type EventType = UserLimitEvent['type'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isOptionalNumber(value: unknown): value is number | undefined {
  return value === undefined || isNumber(value);
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || isString(value);
}

function assertRelevantEnvelope(value: unknown): asserts value is Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error('Event must be an object');
  }

  if (!isString(value.eventId) || !isNumber(value.createdAt)) {
    throw new Error('Event is missing required envelope fields');
  }

  if (!isRecord(value.payload)) {
    throw new Error('Event payload must be an object');
  }
}

function isRelevantEventType(type: unknown): type is EventType {
  return (
    type === 'USER_LIMIT_CREATED' ||
    type === 'USER_LIMIT_PROGRESS_CHANGED' ||
    type === 'USER_LIMIT_RESET'
  );
}

export function parseUserLimitEvent(value: unknown): UserLimitEvent | undefined {
  if (!isRecord(value)) {
    throw new Error('Event must be an object');
  }

  if (!isString(value.type)) {
    throw new Error('Event is missing required envelope fields');
  }

  if (!isRelevantEventType(value.type)) {
    return undefined;
  }

  assertRelevantEnvelope(value);

  const event = value as Record<string, unknown> & { payload: Record<string, unknown>; type: EventType };

  const payload = event.payload;

  switch (event.type) {
    case 'USER_LIMIT_CREATED':
      if (
        !isNumber(payload.activeFrom) ||
        !isString(payload.brandId) ||
        !isString(payload.currencyCode) ||
        !isOptionalNumber(payload.nextResetTime) ||
        !isString(payload.period) ||
        !isString(payload.status) ||
        !isString(payload.type) ||
        !isString(payload.userId) ||
        !isString(payload.userLimitId) ||
        !isString(payload.value)
      ) {
        throw new Error('USER_LIMIT_CREATED payload is invalid');
      }
      break;
    case 'USER_LIMIT_PROGRESS_CHANGED':
      if (
        !isString(payload.amount) ||
        !isString(payload.brandId) ||
        !isString(payload.currencyCode) ||
        !isOptionalNumber(payload.nextResetTime) ||
        !isOptionalString(payload.previousProgress) ||
        !isOptionalString(payload.remainingAmount) ||
        !isString(payload.userId) ||
        !isString(payload.userLimitId)
      ) {
        throw new Error('USER_LIMIT_PROGRESS_CHANGED payload is invalid');
      }
      break;
    case 'USER_LIMIT_RESET':
      if (
        !isString(payload.brandId) ||
        !isString(payload.currencyCode) ||
        !isOptionalNumber(payload.nextResetTime) ||
        !isString(payload.period) ||
        !isOptionalString(payload.resetAmount) ||
        !isOptionalString(payload.resetPercentage) ||
        !isString(payload.type) ||
        !isOptionalString(payload.unusedAmount) ||
        !isString(payload.userId) ||
        !isString(payload.userLimitId)
      ) {
        throw new Error('USER_LIMIT_RESET payload is invalid');
      }
      break;
  }

  return value as unknown as UserLimitEvent;
}
