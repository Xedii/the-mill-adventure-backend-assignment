import type { UserLimit } from './user-limit.js';

export interface UserLimitRepository {
  findById(userLimitId: string): Promise<UserLimit | undefined>;
  save(userLimit: UserLimit): Promise<void>;
  list(): Promise<UserLimit[]>;
}

export class InMemoryUserLimitRepository implements UserLimitRepository {
  readonly #storage = new Map<string, UserLimit>();

  async findById(userLimitId: string): Promise<UserLimit | undefined> {
    const userLimit = this.#storage.get(userLimitId);

    return userLimit ? { ...userLimit } : undefined;
  }

  async save(userLimit: UserLimit): Promise<void> {
    this.#storage.set(userLimit.userLimitId, { ...userLimit });
  }

  async list(): Promise<UserLimit[]> {
    return [...this.#storage.values()]
      .map((userLimit) => ({ ...userLimit }))
      .sort((left, right) => left.userLimitId.localeCompare(right.userLimitId));
  }
}
