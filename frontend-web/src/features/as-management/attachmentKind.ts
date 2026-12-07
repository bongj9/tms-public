// 기술지원 첨부 파일 종류 — 사진은 미리보기·확대, 문서는 종류 배지 + 다운로드/새 탭.
// Teratec·TeraEnt 상세와 서버 상세 원본 엑셀 카드가 같이 쓴다.

export type AttachmentKind = { key: 'image' | 'excel' | 'ppt' | 'docx' | 'pdf' | 'etc'; label: string };

/** 브라우저 file input 의 accept — 백엔드 AttachmentFileValidator 화이트리스트와 같게 유지한다. */
export const ATTACHMENT_ACCEPT = 'image/*,.pdf,.xlsx,.xls,.docx,.doc,.pptx,.ppt';
export const ATTACHMENT_HINT = '사진·PDF·엑셀·워드·PPT, 파일당 10MB 이하';

export function fileKind(fileName?: string | null, contentType?: string | null): AttachmentKind {
  const ext = (fileName?.split('.').pop() ?? '').toLowerCase();
  if (contentType?.startsWith('image/') || ['jpg', 'jpeg', 'jfif', 'png', 'gif', 'webp', 'bmp'].includes(ext)) {
    return { key: 'image', label: '사진' };
  }
  if (['xlsx', 'xlsm', 'xls', 'csv'].includes(ext)) return { key: 'excel', label: 'Excel' };
  if (['pptx', 'ppt'].includes(ext)) return { key: 'ppt', label: 'PPT' };
  if (['docx', 'doc'].includes(ext)) return { key: 'docx', label: 'DOCX' };
  if (ext === 'pdf') return { key: 'pdf', label: 'PDF' };
  return { key: 'etc', label: ext ? ext.toUpperCase() : '파일' };
}

export function isImageAttachment(a: { originalFileName: string; contentType?: string | null }): boolean {
  return fileKind(a.originalFileName, a.contentType).key === 'image';
}

/** blob URL 을 원래 파일명으로 내려받는다. */
export function downloadBlobUrl(url: string, fileName: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
