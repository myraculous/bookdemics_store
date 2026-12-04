export class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export class OutOfStockError extends DomainError {
  constructor(public shortages: Array<{ editionId: string; requested: number; available: number }>) {
    super("out_of_stock", "Not enough stock", shortages);
  }
}

export class InvalidTransitionError extends DomainError {
  constructor(entity: string, from: string, to: string) {
    super("invalid_transition", `${entity} cannot move from ${from} to ${to}`);
  }
}
