import { DEFAULT_DIAGRAM_FILE_NAME } from '../domain/document';

export function titleToFileName(title: string) {
  const normalized = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .toLowerCase();

  if (!normalized) {
    return DEFAULT_DIAGRAM_FILE_NAME;
  }

  return `${normalized.slice(0, 60)}.mmd`;
}

/** FC4.2: the file name of a reused copy, e.g. "release-plan-copy.mmd". */
export function copyFileName(title: string) {
  const base = titleToFileName(title);
  return base === DEFAULT_DIAGRAM_FILE_NAME ? base : base.replace(/\.mmd$/, '').slice(0, 55) + '-copy.mmd';
}
