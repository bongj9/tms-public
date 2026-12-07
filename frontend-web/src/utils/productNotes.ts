const systemNoteSectionPattern = /^\[[A-Z_]+\]$/;

export function extractUserMemo(notes?: string | null) {
  const value = notes?.trim() ?? '';

  if (!value) {
    return '';
  }

  const hasStructuredSections =
    value.includes('[USER_MEMO]') ||
    value.includes('[SYSTEM_INFO]') ||
    value.includes('[PART_LIST]') ||
    value.includes('[LABEL_LIST]');

  if (!hasStructuredSections) {
    return value;
  }

  const lines = value.split(/\r?\n/);
  const startIndex = lines.findIndex(line => line.trim() === '[USER_MEMO]');

  if (startIndex === -1) {
    return '';
  }

  const memoLines: string[] = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const currentLine = lines[index].trim();
    if (systemNoteSectionPattern.test(currentLine)) {
      break;
    }
    memoLines.push(lines[index]);
  }

  return memoLines.join('\n').trim();
}

export function createProductNotes(userMemo: string) {
  const trimmed = userMemo.trim();
  return trimmed ? trimmed : null;
}
