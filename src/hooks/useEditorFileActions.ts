import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { shareLink } from '../utils/web-share';
import { buildShareUrl } from '../utils/persistence';
import { DEFAULT_DIAGRAM_FILE_NAME, type DiagramDocument } from '../domain/document';
import { downloadBlob } from '../utils/download';
import type { EditorGuard } from './workspace';

interface UseEditorFileActionsParams {
  readDraft: () => DiagramDocument;
  confirmDiscardChanges: (action: string) => boolean;
  beginFileRead: () => EditorGuard;
  captureEditor: () => EditorGuard;
  replaceFile: (code: string, fileName: string) => void;
  onFileStatus: (message: string) => void;
  markSaved: (saved: DiagramDocument, fileName: string) => void;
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

export function useEditorFileActions({
  readDraft,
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

  // Download and mark the same snapshot, so the saved flag always describes
  // the bytes that were handed to the browser.
  const saveSnapshot = (requestedName: string) => {
    const saved = readDraft();
    const fileName = normalizeFileName(requestedName, DEFAULT_DIAGRAM_FILE_NAME);
    downloadBlob(new Blob([saved.code], { type: 'text/plain;charset=utf-8' }), fileName);
    markSaved(saved, fileName);
    return true;
  };

  const handleSaveFile = () => saveSnapshot(readDraft().currentFileName);

  const handleSaveAsFile = () => {
    const requestedName = window.prompt('Save diagram as:', readDraft().currentFileName || DEFAULT_DIAGRAM_FILE_NAME);
    return requestedName === null ? false : saveSnapshot(requestedName);
  };

  const handleCopyShareLink = async (prebuilt?: string) => {
    const guard = captureEditor();
    const { code, mermaidConfig } = readDraft();
    const url = prebuilt ?? buildShareUrl(code, mermaidConfig);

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

  // FC4.4: Share… opens the system share sheet with the same link Copy link
  // copies. The link is built synchronously so the sheet opens inside the
  // click. If the platform refuses, the link is copied instead.
  const handleShareLink = async () => {
    const guard = captureEditor();
    const { code, mermaidConfig, currentFileName } = readDraft();
    const url = buildShareUrl(code, mermaidConfig);
    const outcome = await shareLink({ title: currentFileName || 'FlowCanvas diagram', url });
    if (!guard.isCurrentNavigation() || !guard.isCurrentDocument()) return;
    if (outcome === 'unavailable') await handleCopyShareLink(url);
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
    handleShareLink,
  };
}
