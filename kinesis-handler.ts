import type { KinesisStreamEvent, KinesisStreamHandler } from 'aws-lambda';

import { parseUserLimitEvent } from './events.js';
import { UserLimitProjector } from './user-limit-projector.js';
import type { UserLimitRepository } from './user-limit-repository.js';

export interface HandlerDependencies {
  repository: UserLimitRepository;
}

export async function handleUserLimitKinesisEvent(
  event: KinesisStreamEvent,
  dependencies: HandlerDependencies,
): Promise<void> {
  const projector = new UserLimitProjector(dependencies.repository);

  for (const record of event.Records) {
    const rawPayload = Buffer.from(record.kinesis.data, 'base64').toString('utf8');
    const parsedPayload = JSON.parse(rawPayload) as unknown;
    const userLimitEvent = parseUserLimitEvent(parsedPayload);

    if (!userLimitEvent) {
      continue;
    }

    await projector.project(userLimitEvent);
  }
}

export function createUserLimitKinesisHandler(
  dependencies: HandlerDependencies,
): KinesisStreamHandler {
  return async (event) => {
    await handleUserLimitKinesisEvent(event, dependencies);
  };
}
