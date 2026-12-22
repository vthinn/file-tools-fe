import type { LucideIcon } from 'lucide-react';
import { subtitleTool } from '../media/contract';
import { videoToolNames } from '../media/tool-names';
import { tools as pdfTools } from '../pdf/tools';
import {
  Combine, FileImage, FileKey, FileLock2, FileText, FileUp, FileVideo,
  Hash, ImagePlus, Maximize2, Presentation, ScanLine, Scissors, Sheet, Signature, Stamp,
} from 'lucide-react';

export const categories = [
  { id: 'all', label: 'Tất cả' },
  { id: 'pdf', label: 'Công cụ PDF' },
  { id: 'office', label: 'Chuyển đổi Office' },
  { id: 'image', label: 'Ảnh' },
  { id: 'ocr', label: 'OCR' },
  { id: 'video', label: 'Công cụ Video' },
] as const;

export type Category = typeof categories[number]['id'];
type ToolCategory = Exclude<Category, 'all'>;
type ToolGroupId = 'pdf' | 'video' | 'chuyen-doi';

export type ToolGroup = {
  id: ToolGroupId;
  href: string;
  title: string;
  description: string;
  categories: readonly ToolCategory[];
};

export const toolGroups: readonly ToolGroup[] = [
  {
    id: 'pdf', href: '/cong-cu/pdf', title: 'Công cụ PDF',
    description: 'Ghép, tách, chuyển Word sang PDF và chỉnh sửa tài liệu PDF.',
    categories: ['pdf'],
  },
  {
    id: 'video', href: '/cong-cu/video', title: 'Công cụ Video',
    description: 'Cắt đoạn cần giữ hoặc giảm dung lượng video MP4.',
    categories: ['video'],
  },
  {
    id: 'chuyen-doi', href: '/cong-cu/chuyen-doi', title: 'Chuyển đổi định dạng',
    description: 'Chuyển đổi giữa PDF, tài liệu Office và ảnh. Nhận dạng chữ từ ảnh và bản scan.',
    categories: ['office', 'image', 'ocr'],
  },
];

export type Capability = 'scanXlsx' | 'editablePptx' | 'videoConvert' | 'videoMerge' | 'videoEdits' | 'videoReframe' | 'videoAudioExtract' | 'videoSubtitles';
export type ToolCard = {
  href: string;
  title: string;
  description: string;
  category: ToolCategory;
  group?: ToolGroupId;
  tone?: 'pdf' | 'office' | 'excel' | 'image' | 'ocr' | 'video';
  icon: LucideIcon;
  keywords?: string;
  experimental?: Capability;
};

export const catalog: readonly ToolCard[] = [
  { href: '/pdf/merge', title: pdfTools.merge.title, description: 'Ghép nhiều tệp PDF theo thứ tự bạn chọn.', category: 'pdf', icon: Combine, keywords: 'gộp ghép nối hợp nhất sắp xếp thứ tự' },
  { href: '/pdf/split', title: pdfTools.split.title, description: 'Trích trang lẻ hoặc nhiều khoảng sang một PDF mới.', category: 'pdf', icon: Scissors, keywords: 'cắt trang trích riêng' },
  { href: '/word-to-pdf', title: 'Word sang PDF', description: 'Chuyển tài liệu Word .docx thành PDF.', category: 'office', group: 'pdf', icon: FileText, keywords: 'chuyển docx office libreoffice' },
  { href: '/pdf/compress', title: 'Nén PDF', description: 'Giữ nguyên chất lượng hoặc nén mạnh để giảm dung lượng.', category: 'pdf', icon: Maximize2, keywords: 'giảm dung lượng làm nhỏ tệp chất lượng' },
  { href: '/pdf-to-xlsx', title: 'PDF sang Excel', description: 'Trích bảng có đường kẻ và giữ mã có số 0 ở đầu.', category: 'office', tone: 'excel', icon: Sheet, keywords: 'giữ số 0 số không số 0 đầu bảng xlsx' },
  { href: '/video/download', title: 'Tải video từ liên kết', description: 'Dán link YouTube, Facebook, TikTok, Instagram, X (Twitter), Vimeo, Dailymotion hoặc MP4 trực tiếp từ nguồn đã bật.', category: 'video', icon: FileVideo, keywords: 'youtube facebook tiktok instagram reel twitter vimeo link mp4 download tải video' },
  { href: '/video/trim', title: videoToolNames.trim, description: 'Xem trước và chọn chính xác đoạn video cần giữ.', category: 'video', icon: Scissors, keywords: 'mp4 trim mốc đầu mốc cuối timeline' },
  { href: '/ocr', title: 'OCR tiếng Việt', description: 'Nhận dạng ảnh và PDF scan. Tải TXT hoặc PDF tìm kiếm.', category: 'ocr', icon: ScanLine, keywords: 'nhận diện văn bản tìm kiếm chữ scan tesseract việt anh' },
  { href: '/pdf-to-docx', title: 'PDF sang Word', description: 'Tái dựng chữ, ảnh và bảng có đường kẻ trong Word.', category: 'office', icon: FileText, keywords: 'docx sửa chỉnh sửa văn bản' },
  { href: '/pdf/protect', title: 'Đặt mật khẩu PDF', description: 'Bảo vệ tệp PDF bằng mật khẩu mở tệp.', category: 'pdf', icon: FileLock2, keywords: 'mã hoá mã hóa AES bảo mật protect' },
  { href: '/pdf/sign', title: 'Chèn hình chữ ký', description: 'Vẽ tay hoặc đặt ảnh chữ ký lên trang PDF.', category: 'pdf', icon: Signature, keywords: 'ký tên chữ ký vẽ ảnh' },
  { href: '/pdf/watermark', title: 'Đóng watermark PDF', description: 'Chèn chữ hoặc ảnh với độ mờ và góc xoay tùy chọn.', category: 'pdf', icon: Stamp, keywords: 'dấu chìm đóng dấu bản quyền' },
  { href: '/pdf/page-numbers', title: 'Đánh số trang PDF', description: 'Chọn phạm vi, định dạng và tùy chọn bỏ bìa.', category: 'pdf', icon: Hash, keywords: 'số thứ tự phân trang' },
  { href: '/pdf/unlock', title: 'Gỡ mật khẩu PDF', description: 'Mở khóa PDF bằng mật khẩu hiện tại.', category: 'pdf', icon: FileKey, keywords: 'bảo mật mật khẩu mở khóa unlock' },
  { href: '/pdf-to-pptx', title: 'PDF sang PowerPoint', description: 'Giữ hình thức PDF bằng một ảnh trên mỗi slide.', category: 'office', icon: Presentation, keywords: 'pptx trình chiếu giữ bố cục slide' },
  { href: '/pdf-to-pptx?mode=editable', title: 'PDF sang slide chỉnh sửa', description: 'Tạo hộp chữ, ảnh riêng và bảng có thể sửa ô.', category: 'office', icon: Presentation, keywords: 'pptx powerpoint đối tượng sửa bảng', experimental: 'editablePptx' },
  { href: '/pdf-scan-to-xlsx', title: 'PDF scan sang Excel', description: 'OCR bảng có lưới và đánh dấu các ô cần rà soát.', category: 'ocr', icon: Sheet, keywords: 'giữ số 0 bảng scan xlsx trích xuất excel', experimental: 'scanXlsx' },
  { href: '/pptx-to-pdf', title: 'PowerPoint sang PDF', description: 'Xuất các slide hiển thị theo đúng thứ tự.', category: 'office', icon: Presentation, keywords: 'pptx slide trình chiếu' },
  { href: '/excel-to-pdf', title: 'Excel sang PDF', description: 'Chọn sheet và xuất theo vùng in hoặc vừa chiều ngang.', category: 'office', tone: 'excel', icon: Sheet, keywords: 'xlsx bảng tính in' },
  { href: '/pdf/to-jpg', title: 'PDF sang JPG', description: 'Xuất trang thành ảnh JPG hoặc ZIP nếu có nhiều trang.', category: 'image', icon: FileImage, keywords: 'jpeg hình ảnh' },
  { href: '/pdf/to-png', title: 'PDF sang PNG', description: 'Xuất trang thành ảnh PNG hoặc ZIP nếu có nhiều trang.', category: 'image', icon: FileImage, keywords: 'hình ảnh' },
  { href: '/pdf/from-jpg', title: 'JPG sang PDF', description: 'Gom ảnh JPG, sắp xếp trang và chọn khổ giấy.', category: 'image', icon: ImagePlus, keywords: 'jpeg hình ảnh chèn ảnh' },
  { href: '/pdf/from-png', title: 'PNG sang PDF', description: 'Gom ảnh PNG và chọn khổ trang cho tài liệu.', category: 'image', icon: FileUp, keywords: 'hình ảnh chèn ảnh' },
  { ...subtitleTool, category: 'video', icon: FileVideo, experimental: 'videoSubtitles', keywords: 'phụ đề subtitle captions stt translate dịch' },
  { href: '/video/extract-audio', title: videoToolNames['extract-audio'], description: 'Trích track âm thanh từ MP4 để tải MP3 hoặc WAV.', category: 'video', icon: FileVideo, experimental: 'videoAudioExtract' },
  { href: '/video/reframe', title: videoToolNames.reframe, description: 'Đổi tỷ lệ MP4 và xem trước vùng cắt.', category: 'video', icon: FileVideo, experimental: 'videoReframe' },
  { href: '/video/rotate', title: videoToolNames.rotate, description: 'Xoay clip MP4 bị sai hướng.', category: 'video', icon: FileVideo, experimental: 'videoEdits' },
  { href: '/video/mute', title: videoToolNames.mute, description: 'Xóa âm thanh khỏi clip MP4.', category: 'video', icon: FileVideo, experimental: 'videoEdits' },
  { href: '/video/merge', title: videoToolNames.merge, description: 'Ghép các clip MP4 theo thứ tự bạn chọn.', category: 'video', icon: FileVideo, experimental: 'videoMerge' },
  { href: '/video/convert-mp4', title: videoToolNames['convert-mp4'], description: 'Chuyển MOV, AVI, MKV và WebM sang MP4 dùng cho PowerPoint.', category: 'video', icon: FileVideo, experimental: 'videoConvert' },
  { href: '/video/compress', title: videoToolNames.compress, description: 'Chọn giữ chất lượng hoặc ưu tiên tệp nhỏ hơn.', category: 'video', icon: FileVideo, keywords: 'mp4 giảm dung lượng thu nhỏ ffmpeg' },
];

export function belongsToGroup(tool: ToolCard, group: ToolGroup) {
  return tool.group ? tool.group === group.id : group.categories.includes(tool.category);
}

export function searchKey(value: string) {
  return value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}+/gu, '')
    .replaceAll('đ', 'd').trim().replace(/\s+/g, ' ');
}
