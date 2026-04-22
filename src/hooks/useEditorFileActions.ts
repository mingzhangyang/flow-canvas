import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { buildShareUrl } from '../utils/persistence';

interface UseEditorFileActionsParams {
  code: string;
  setCode: (value: string) => void;
  activateCodeTab: () => void;
  focusMobileEditor: () => void;
}

export function useEditorFileActions({
  code,
  setCode,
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
    if (code.trim() && !window.confirm('Clear the current diagram and start a new file?')) {
      return;
    }
    setCode('');
    activateCodeTab();
  };

  const handleOpenFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const fileText = await file.text();
      setCode(fileText);
      activateCodeTab();
      focusMobileEditor();
    } finally {
      event.target.value = '';
    }
  };

  const handleSaveFile = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `flowcanvas-${Date.now()}.mmd`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyShareLink = async () => {
    const url = buildShareUrl(code);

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
    handleCopyShareLink,
  };
}
