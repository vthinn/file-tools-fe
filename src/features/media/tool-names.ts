import type { VideoOptions } from './contract';

export const videoToolNames = {
  'convert-mp4': 'Chuyển sang MP4',
  merge: 'Ghép Video',
  trim: 'Cắt Video',
  compress: 'Nén Video',
} satisfies Record<VideoOptions['tool'], string>;
