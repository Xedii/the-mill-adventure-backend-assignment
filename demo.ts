import { readFile } from 'node:fs/promises';

import { parseUserLimitEvent } from './events.js';
import { InMemoryUserLimitRepository } from './user-limit-repository.js';
import { UserLimitProjector } from './user-limit-projector.js';

async function main(): Promise<void> {
  const rawEvents = await readFile(new URL('../events.json', import.meta.url), 'utf8');
  const parsedEvents = JSON.parse(rawEvents) as unknown[];
  const relevantEvents = parsedEvents
    .map((event) => parseUserLimitEvent(event))
    .filter((event) => event !== undefined);

  const repository = new InMemoryUserLimitRepository();
  const projector = new UserLimitProjector(repository);
  const results: unknown[] = [];

  for (const event of relevantEvents) {
    results.push(await projector.project(event));
  }

  console.log('Projection results:');
  console.log(JSON.stringify(results, null, 2));
  console.log();
  console.log('Final user limits:');
  console.log(JSON.stringify(await repository.list(), null, 2));
}

void main();
