import type { VideoOptions } from './contract';

export const videoToolNames = {
  trim: 'Cắt Video',
  compress: 'Nén Video',
} satisfies Record<VideoOptions['tool'], string>;
