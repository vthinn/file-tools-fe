export const tools = {
  merge: {
    title: 'Ghép PDF',
    description: 'Đổi thứ tự tệp và ghép tất cả các trang thành một PDF.',
    outputName: 'pdf-da-gop.pdf',
  },
  split: {
    title: 'Tách PDF',
    description: 'Trích một trang hoặc nhiều khoảng trang thành PDF riêng.',
    outputName: 'pdf-da-tach.pdf',
  },
} as const;

export type Tool = keyof typeof tools;
