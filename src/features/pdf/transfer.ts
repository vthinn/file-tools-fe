'use client';

type Target = 'page-numbers' | 'compress';

let pending: { target: Target; file: File } | undefined;

export function preparePdfTransfer(target: Target, file: File) {
  pending = { target, file };
  return `/pdf/${target}`;
}

export function takePdfTransfer(target: Target) {
  if (pending?.target !== target) return undefined;
  const file = pending.file;
  pending = undefined;
  return file;
}
