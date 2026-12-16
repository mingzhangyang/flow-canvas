import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { buildShareUrl } from '../utils/persistence';
import { type MermaidRenderConfig } from '../config/mermaid-config';
import { DEFAULT_DIAGRAM_FILE_NAME } from '../domain/document';
import type { EditorGuard } from './workspace';

interface UseEditorFileActionsParams {
  code: string;
  mermaidConfig: MermaidRenderConfig;
  currentFileName: string;
  confirmDiscardChanges: (action: string) => boolean;
  beginFileRead: () => EditorGuard;
  captureEditor: () => EditorGuard;
  replaceFile: (code: string, fileName: string) => void;
  onFileStatus: (message: string) => void;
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
  currentFileName,
  confirmDiscardChanges,
  beginFileRead,
  captureEditor,
  replaceFile,
  onFileStatus,
  markSaved,
  activateCodeTab,
  focusMobileEditor,
}: UseEditorFileActionsParams) {
  const [shareStatus, setShareStatus] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const readSequence = useRef(0);

  useEffect(() => {
    if (!shareStatus) return;
    const timer = setTimeout(() => setShareStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [shareStatus]);

  const handleNewFile = () => {
    if (!confirmDiscardChanges('creating a new diagram')) {
      return false;
    }
    replaceFile('', DEFAULT_DIAGRAM_FILE_NAME);
    activateCodeTab();
    return true;
  };

  const handleOpenFile = () => {
    if (!confirmDiscardChanges('opening another file')) {
      return false;
    }
    if (!fileInputRef.current) return false;
    fileInputRef.current.click();
    return true;
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    const sequence = ++readSequence.current;
    const { isCurrentNavigation, isCurrentDocument } = beginFileRead();
    const isLatestImport = () => sequence === readSequence.current && isCurrentNavigation();
    try {
      const fileText = await file.text();
      // Superseded imports must not mutate any current UI feedback.
      if (!isLatestImport()) return;
      if (!isCurrentDocument()) {
        onFileStatus('File open cancelled because the document changed while reading.');
        return;
      }
      replaceFile(fileText, normalizeFileName(file.name, DEFAULT_DIAGRAM_FILE_NAME));
      activateCodeTab();
      focusMobileEditor();
    } catch {
      if (isLatestImport() && isCurrentDocument()) {
        onFileStatus('Could not read the selected file. Your current diagram was not replaced.');
      }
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
    const guard = captureEditor();
    const url = buildShareUrl(code, mermaidConfig);

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        if (!guard.isCurrentNavigation() || !guard.isCurrentDocument()) return;
        setShareStatus('Share link copied');
        return;
      }
      throw new Error('Clipboard unavailable');
    } catch {
      if (!guard.isCurrentNavigation() || !guard.isCurrentDocument()) return;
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
