// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
export function moveReference<T>(items: T[], from: number, to: number): T[] {
  if (
    !Number.isInteger(from) || !Number.isInteger(to) ||
    from < 0 || to < 0 || from >= items.length || to >= items.length || from === to
  ) return items;

  const next = items.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function appendImageToken(text: string, token: string): string {
  return text + (text && !/\s$/.test(text) ? ' ' : '') + token;
}
