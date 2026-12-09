export const markTools = {
  sign: { title: 'Chèn hình chữ ký', description: 'Vẽ tay hoặc dùng ảnh chữ ký, rồi đặt trên trang PDF.', output: 'pdf-co-chu-ky.pdf' },
  watermark: { title: 'Đóng watermark PDF', description: 'Chèn chữ hoặc ảnh bán trong suốt vào các trang đã chọn.', output: 'pdf-co-watermark.pdf' },
  'page-numbers': { title: 'Đánh số trang PDF', description: 'Đánh số cho cả tài liệu hoặc một khoảng trang.', output: 'pdf-da-danh-so.pdf' },
} as const;

export type MarkTool = keyof typeof markTools;

export function isMarkTool(value: string): value is MarkTool {
  return Object.hasOwn(markTools, value);
}
