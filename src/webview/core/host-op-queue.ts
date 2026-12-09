// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
let pendingHostOp = Promise.resolve();

export function runHostOp<T>(fn: () => T | PromiseLike<T>): Promise<T> {
  const operation = pendingHostOp.then(fn);
  pendingHostOp = operation.then(() => undefined, () => undefined);
  return operation;
}
