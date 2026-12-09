import type { Tool } from './tools';

export type Request =
  | { kind: 'inspect'; files: File[]; existingPages: number }
  | { kind: 'export'; files: File[]; tool: Tool; range: string };

export type Response =
  | { kind: 'inspected'; pages: number[] }
  | { kind: 'exported'; bytes: ArrayBuffer; pages: number }
  | { kind: 'error'; message: string };
