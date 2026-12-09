let pendingHostOp = Promise.resolve();

export function runHostOp<T>(fn: () => T | PromiseLike<T>): Promise<T> {
  const operation = pendingHostOp.then(fn);
  pendingHostOp = operation.then(() => undefined, () => undefined);
  return operation;
}
