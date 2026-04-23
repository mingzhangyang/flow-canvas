import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { buildShareUrl } from '../utils/persistence';
import { type MermaidRenderConfig } from '../MermaidViewer';

export const DEFAULT_DIAGRAM_FILE_NAME = 'untitled.mmd';

interface UseEditorFileActionsParams {
  code: string;
  mermaidConfig: MermaidRenderConfig;
  setCode: (value: string) => void;
  currentFileName: string;
  hasUnsavedChanges: boolean;
  confirmDiscardChanges: (action: string) => boolean;
  markReset: (fileName: string) => void;
  markSaved: (fileName: string) => void;
  activateCodeTab: () => void;
  focusMobileEditor: () => void;
}

function normalizeFileName(rawName: string, fallbackName = DEFAULT_DIAGRAM_FILE_NAME) {
  let normalized = rawName
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-');

  if (!normalized) {
    normalized = fallbackName;
  }

  if (!/\.[A-Za-z0-9]+$/.test(normalized)) {
    normalized = `${normalized}.mmd`;
  }

  return normalized;
}

function downloadTextFile(contents: string, fileName: string) {
  const blob = new Blob([contents], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function useEditorFileActions({
  code,
  mermaidConfig,
  setCode,
  currentFileName,
  hasUnsavedChanges,
  confirmDiscardChanges,
  markReset,
  markSaved,
  activateCodeTab,
  focusMobileEditor,
}: UseEditorFileActionsParams) {
  const [shareStatus, setShareStatus] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!shareStatus) return;
    const timer = setTimeout(() => setShareStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [shareStatus]);

  const handleNewFile = () => {
    if (hasUnsavedChanges && !confirmDiscardChanges('creating a new diagram')) {
      return false;
    }
    setCode('');
    markReset(DEFAULT_DIAGRAM_FILE_NAME);
    activateCodeTab();
    return true;
  };

  const handleOpenFile = () => {
    if (hasUnsavedChanges && !confirmDiscardChanges('opening another file')) {
      return false;
    }
    fileInputRef.current?.click();
    return true;
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const fileText = await file.text();
      setCode(fileText);
      markReset(normalizeFileName(file.name, DEFAULT_DIAGRAM_FILE_NAME));
      activateCodeTab();
      focusMobileEditor();
    } finally {
      event.target.value = '';
    }
  };

  const handleSaveFile = () => {
    const fileName = normalizeFileName(currentFileName, DEFAULT_DIAGRAM_FILE_NAME);
    downloadTextFile(code, fileName);
    markSaved(fileName);
    return true;
  };

  const handleSaveAsFile = () => {
    const requestedName = window.prompt('Save diagram as:', currentFileName || DEFAULT_DIAGRAM_FILE_NAME);
    if (requestedName === null) {
      return false;
    }

    const fileName = normalizeFileName(requestedName, DEFAULT_DIAGRAM_FILE_NAME);
    downloadTextFile(code, fileName);
    markSaved(fileName);
    return true;
  };

  const handleCopyShareLink = async () => {
    const url = buildShareUrl(code, mermaidConfig);

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareStatus('Share link copied');
        return;
      }
      throw new Error('Clipboard unavailable');
    } catch {
      window.prompt('Copy this share link:', url);
      setShareStatus('Share link opened in prompt');
    }
  };

  return {
    fileInputRef,
    shareStatus,
    handleNewFile,
    handleOpenFile,
    handleFileChange,
    handleSaveFile,
    handleSaveAsFile,
    handleCopyShareLink,
  };
}
