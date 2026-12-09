export const imageTools = {
  'to-jpg': { title: 'PDF sang JPG', description: 'Xuất trang PDF thành ảnh JPG.', format: 'jpg', direction: 'export' },
  'to-png': { title: 'PDF sang PNG', description: 'Xuất trang PDF thành ảnh PNG.', format: 'png', direction: 'export' },
  'from-jpg': { title: 'JPG sang PDF', description: 'Gộp ảnh JPG hoặc JPEG thành một tệp PDF.', format: 'jpg', direction: 'import' },
  'from-png': { title: 'PNG sang PDF', description: 'Gộp ảnh PNG thành một tệp PDF.', format: 'png', direction: 'import' },
} as const;

export type ImageTool = keyof typeof imageTools;
export type Format = 'jpg' | 'png';

export function isImageTool(value: string): value is ImageTool {
  return Object.hasOwn(imageTools, value);
}
