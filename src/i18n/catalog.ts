export const englishGroups = { pdf: 'PDF tools', video: 'Video tools', 'chuyen-doi': 'File converters' } as const;

export const englishGroupDescriptions = {
  pdf: 'Merge, split, convert and edit PDF documents.',
  video: 'Trim, compress and convert videos, or extract audio.',
  'chuyen-doi': 'Convert PDFs, Office documents and images, or recognize text from scans.',
} as const;

export const englishCategories = { all: 'All', pdf: 'PDF tools', office: 'Office converters', image: 'Images', ocr: 'OCR', video: 'Video tools' } as const;

export const englishTools: Record<string, readonly [string, string]> = {
  '/pdf/merge': ['Merge PDF', 'Combine PDFs in the order you choose.'],
  '/pdf/split': ['Split PDF', 'Export selected pages or ranges as a new PDF.'],
  '/word-to-pdf': ['Word to PDF', 'Convert a DOCX document to PDF.'],
  '/pdf/compress': ['Compress PDF', 'Reduce PDF size with two compression modes.'],
  '/pdf-to-xlsx': ['PDF to Excel', 'Extract tables into Excel cells, keep leading zeros and record source pages. See supported table types below.'],
  '/video/trim': ['Trim video', 'Preview the clip and select the segment to keep.'],
  '/ocr': ['Vietnamese OCR', 'Recognize text and download TXT or a searchable PDF.'],
  '/pdf-to-docx': ['PDF to Word', 'Recreate text, images and ruled tables in Word.'],
  '/pdf/protect': ['Protect PDF', 'Set a password for opening the PDF.'],
  '/pdf/sign': ['Add a signature image', 'Draw a signature or place an image on the PDF.'],
  '/pdf/watermark': ['Watermark PDF', 'Add text or an image and adjust opacity and rotation.'],
  '/pdf/page-numbers': ['Number PDF pages', 'Choose a range and page numbering format.'],
  '/pdf/unlock': ['Unlock PDF', 'Remove protection using the current password.'],
  '/pdf-to-pptx': ['PDF to PowerPoint', 'Convert each PDF page into a slide using your chosen mode and size.'],
  '/pdf-to-pptx?mode=editable': ['PDF to editable slides', 'Create editable text boxes, images and tables.'],
  '/pdf-scan-to-xlsx': ['Scanned PDF to Excel', 'Recognize ruled tables and flag cells for review.'],
  '/pptx-to-pdf': ['PowerPoint to PDF', 'Export visible slides in order.'],
  '/excel-to-pdf': ['Excel to PDF', 'Select sheets and export using print settings.'],
  '/pdf/to-jpg': ['PDF to JPG', 'Export JPG images or a ZIP for multiple pages.'],
  '/pdf/to-png': ['PDF to PNG', 'Export PNG images or a ZIP for multiple pages.'],
  '/pdf/from-jpg': ['JPG to PDF', 'Arrange JPG images and choose a PDF page size.'],
  '/pdf/from-png': ['PNG to PDF', 'Arrange PNG images and choose a PDF page size.'],
  '/video/subtitles': ['Create and translate subtitles', 'Create subtitles or translate an existing track and burn them into an MP4.'],
  '/video/extract-audio': ['Extract audio', 'Download an audio track as MP3 or WAV.'],
  '/video/reframe': ['Reframe video', 'Choose an aspect ratio and preview the crop.'],
  '/video/rotate': ['Rotate video', 'Correct the orientation of an MP4 clip.'],
  '/video/mute': ['Mute video', 'Remove audio tracks from an MP4 clip.'],
  '/video/merge': ['Merge videos', 'Join MP4 clips in the order you choose.'],
  '/video/convert-mp4': ['Convert to MP4', 'Convert MOV, AVI, MKV and WebM to MP4.'],
  '/video/download': ['Download video from a link', 'Paste a YouTube, Facebook, TikTok, Instagram, X (Twitter), Vimeo, Dailymotion or direct MP4 link from an enabled source.'],
  '/video/youtube': ['Download YouTube video', 'Paste a YouTube link to download the video as MP4.'],
  '/video/compress': ['Compress video', 'Choose between preserving quality and a smaller file.'],
};
