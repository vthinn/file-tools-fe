import type { VideoOptions } from './contract';

export const videoToolNames = {
  'extract-audio': 'Trích xuất âm thanh',
  'convert-mp4': 'Chuyển sang MP4',
  reframe: 'Đổi khung hình',
  rotate: 'Xoay Video',
  mute: 'Tắt tiếng Video',
  merge: 'Ghép Video',
  trim: 'Cắt Video',
  compress: 'Nén Video',
} satisfies Record<VideoOptions['tool'], string>;
