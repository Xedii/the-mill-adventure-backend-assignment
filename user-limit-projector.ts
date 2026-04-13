import type {
  UserLimitCreatedEvent,
  UserLimitEvent,
  UserLimitProgressChangedEvent,
  UserLimitResetEvent,
} from './events.js';
import type { UserLimit } from './user-limit.js';
import type { UserLimitRepository } from './user-limit-repository.js';

function normalizeDecimal(value: string): string {
  if (!value.includes('.')) {
    return value.replace(/^0+(?=\d)/, '') || '0';
  }

  const [integerPart = '0', fractionPart = ''] = value.split('.');
  const normalizedInteger = integerPart.replace(/^0+(?=\d)/, '') || '0';
  const normalizedFraction = fractionPart.replace(/0+$/, '');

  return normalizedFraction.length > 0
    ? `${normalizedInteger}.${normalizedFraction}`
    : normalizedInteger;
}

function toScaledInteger(value: string, scale: number): bigint {
  const [integerPart = '0', fractionPart = ''] = normalizeDecimal(value).split('.');

  return BigInt(`${integerPart}${fractionPart.padEnd(scale, '0')}`);
}

function fromScaledInteger(value: bigint, scale: number): string {
  const absoluteValue = value < 0 ? value * BigInt(-1) : value;
  const paddedValue = absoluteValue.toString().padStart(scale + 1, '0');

  if (scale === 0) {
    return `${value < 0 ? '-' : ''}${normalizeDecimal(paddedValue)}`;
  }

  const integerPart = paddedValue.slice(0, -scale);
  const fractionPart = paddedValue.slice(-scale);

  return `${value < 0 ? '-' : ''}${normalizeDecimal(`${integerPart}.${fractionPart}`)}`;
}

function decimalScale(...values: string[]): number {
  return Math.max(...values.map((value) => value.split('.')[1]?.length ?? 0));
}

function addDecimalStrings(left: string, right: string): string {
  const scale = decimalScale(left, right);

  return fromScaledInteger(
    toScaledInteger(left, scale) + toScaledInteger(right, scale),
    scale,
  );
}

function subtractDecimalStrings(left: string, right: string): string {
  const scale = decimalScale(left, right);

  return fromScaledInteger(
    toScaledInteger(left, scale) - toScaledInteger(right, scale),
    scale,
  );
}

function withOptionalNextResetTime(
  userLimit: UserLimit,
  nextResetTime: number | undefined,
): UserLimit {
  if (nextResetTime === undefined) {
    return { ...userLimit };
  }

  return {
    ...userLimit,
    nextResetTime,
  };
}

export interface ProjectionResult {
  action: 'created' | 'updated' | 'ignored';
  eventId: string;
  reason?: string;
  userLimitId: string;
}

export class UserLimitProjector {
  constructor(private readonly repository: UserLimitRepository) {}

  async project(event: UserLimitEvent): Promise<ProjectionResult> {
    switch (event.type) {
      case 'USER_LIMIT_CREATED':
        return this.handleCreated(event);
      case 'USER_LIMIT_PROGRESS_CHANGED':
        return this.handleProgressChanged(event);
      case 'USER_LIMIT_RESET':
        return this.handleReset(event);
    }
  }

  private async handleCreated(event: UserLimitCreatedEvent): Promise<ProjectionResult> {
    const existingUserLimit = await this.repository.findById(event.payload.userLimitId);

    if (existingUserLimit) {
      return {
        action: 'ignored',
        eventId: event.eventId,
        reason: 'limit already exists',
        userLimitId: event.payload.userLimitId,
      };
    }

    const userLimit = withOptionalNextResetTime(
      {
        activeFrom: event.payload.activeFrom,
        brandId: event.payload.brandId,
        createdAt: event.createdAt,
        currencyCode: event.payload.currencyCode,
        period: event.payload.period,
        progress: '0',
        status: event.payload.status,
        type: event.payload.type,
        userId: event.payload.userId,
        userLimitId: event.payload.userLimitId,
        value: event.payload.value,
      },
      event.payload.nextResetTime,
    );

    await this.repository.save(userLimit);

    return {
      action: 'created',
      eventId: event.eventId,
      userLimitId: event.payload.userLimitId,
    };
  }

  private deriveNextProgress(
    userLimit: UserLimit,
    event: UserLimitProgressChangedEvent,
  ): string {
    if (event.payload.remainingAmount) {
      return normalizeDecimal(
        subtractDecimalStrings(userLimit.value, event.payload.remainingAmount),
      );
    }

    const baseProgress = event.payload.previousProgress ?? userLimit.progress ?? '0';

    return normalizeDecimal(addDecimalStrings(baseProgress, event.payload.amount));
  }

  private async handleProgressChanged(
    event: UserLimitProgressChangedEvent,
  ): Promise<ProjectionResult> {
    const userLimit = await this.repository.findById(event.payload.userLimitId);

    if (!userLimit) {
      return {
        action: 'ignored',
        eventId: event.eventId,
        reason: 'progress event received before create',
        userLimitId: event.payload.userLimitId,
      };
    }

    const currentProgress = normalizeDecimal(userLimit.progress ?? '0');

    if (
      event.payload.previousProgress !== undefined &&
      currentProgress !== normalizeDecimal(event.payload.previousProgress)
    ) {
      return {
        action: 'ignored',
        eventId: event.eventId,
        reason: 'stale progress event',
        userLimitId: event.payload.userLimitId,
      };
    }

    const nextProgress = this.deriveNextProgress(userLimit, event);
    const nextResetTime = event.payload.nextResetTime ?? userLimit.nextResetTime;

    if (
      currentProgress === nextProgress &&
      userLimit.nextResetTime === nextResetTime
    ) {
      return {
        action: 'ignored',
        eventId: event.eventId,
        reason: 'duplicate progress event',
        userLimitId: event.payload.userLimitId,
      };
    }

    await this.repository.save(
      withOptionalNextResetTime(
        {
          ...userLimit,
          progress: nextProgress,
        },
        nextResetTime,
      ),
    );

    return {
      action: 'updated',
      eventId: event.eventId,
      userLimitId: event.payload.userLimitId,
    };
  }

  private async handleReset(event: UserLimitResetEvent): Promise<ProjectionResult> {
    const userLimit = await this.repository.findById(event.payload.userLimitId);

    if (!userLimit) {
      return {
        action: 'ignored',
        eventId: event.eventId,
        reason: 'reset event received before create',
        userLimitId: event.payload.userLimitId,
      };
    }

    const nextResetTime = event.payload.nextResetTime ?? userLimit.nextResetTime;

    if ((userLimit.progress ?? '0') === '0' && userLimit.nextResetTime === nextResetTime) {
      return {
        action: 'ignored',
        eventId: event.eventId,
        reason: 'duplicate reset event',
        userLimitId: event.payload.userLimitId,
      };
    }

    await this.repository.save(
      withOptionalNextResetTime(
        {
          ...userLimit,
          progress: '0',
        },
        nextResetTime,
      ),
    );

    return {
      action: 'updated',
      eventId: event.eventId,
      userLimitId: event.payload.userLimitId,
    };
  }
}
