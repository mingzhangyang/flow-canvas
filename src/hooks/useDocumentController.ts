import { type Dispatch, type SetStateAction, useState } from 'react';
import { publishDiagramToGallery } from '../api/gallery';
import type { MermaidRenderConfig } from '../config/mermaid-config';
import { editCode, editConfig, fileDownloaded, finishLibrarySave, openDocument, unlinkDocument } from '../domain/document';
import { copyFileName, titleToFileName } from '../utils/file-name';
import { LocalDiagramConflictError, saveLocalDiagram, type LocalDiagram } from '../utils/local-gallery';
import { useEditorFileActions } from './useEditorFileActions';
import type { DocumentActions, EditorFeedback } from './workspace';

export function useDocumentController(
  actions: DocumentActions,
  { activateCodeTab, focusMobileEditor, reportStatus }: EditorFeedback,
) {
  const { readDraft, isCurrentEditor, captureEditor, commitDraft, confirmDiscardChanges, beginFileRead, navigateToGallery } = actions;
  const [isPublishingToGallery, setIsPublishingToGallery] = useState(false);

  const files = useEditorFileActions({
    captureEditor,
    readDraft,
    confirmDiscardChanges,
    beginFileRead,
    replaceFile: (code, name) => commitDraft(openDocument(code, readDraft().mermaidConfig, name)),
    markSaved: (saved, fileName) => {
      commitDraft(fileDownloaded(saved, fileName, Date.now()));
      if (saved.configDirty) reportStatus('File contains code only. Save to Local to keep your settings.');
    },
    onFileStatus: reportStatus,
    activateCodeTab,
    focusMobileEditor,
  });

  // FC4.2: a template always opens as a new untitled document with the
  // current render settings. It never edits the current document, which keeps
  // its file name, library link and text; unsaved work is behind the prompt.
  const handleOpenTemplate = (label: string, code: string) => {
    if (!confirmDiscardChanges(`opening the "${label}" template`)) return false;
    commitDraft(openDocument(code, readDraft().mermaidConfig));
    activateCodeTab();
    focusMobileEditor();
    return true;
  };

  // FC4.2: one-click reuse. A gallery or library diagram opens as a new
  // document with its own settings, unlinked from its source, so saving it
  // can never write over the original.
  const handleReuseDiagram = (diagram: { title: string; code: string; config: MermaidRenderConfig }) => {
    if (!isCurrentEditor()) return false;
    if (!confirmDiscardChanges(`opening a copy of "${diagram.title}"`)) return false;
    commitDraft(openDocument(diagram.code, diagram.config, copyFileName(diagram.title)));
    activateCodeTab();
    focusMobileEditor();
    return true;
  };

  const handleCodeChange = (value: string) => {
    commitDraft(editCode(readDraft(), value));
  };

  const handleMermaidConfigChange: Dispatch<SetStateAction<MermaidRenderConfig>> = (updater) => {
    const current = readDraft();
    commitDraft(editConfig(current, typeof updater === 'function' ? updater(current.mermaidConfig) : updater));
  };

  const handleLoadFromLocalLibrary = (diagram: LocalDiagram) => {
    if (!isCurrentEditor()) return false;
    if (!confirmDiscardChanges('loading a local diagram')) return false;
    commitDraft(openDocument(diagram.code, diagram.config, titleToFileName(diagram.title), diagram));
    activateCodeTab();
    focusMobileEditor();
    return true;
  };

  const handleSaveToLocalLibrary = async (forceCopy = false) => {
    const submitted = readDraft();
    const { code, mermaidConfig, currentLocalDiagramId, localDiagramRevision, currentFileName } = submitted;

    if (!code.trim()) {
      reportStatus('Cannot save an empty diagram');
      return null;
    }

    let saved: LocalDiagram;
    try {
      if (currentLocalDiagramId && !forceCopy) {
        saved = await saveLocalDiagram({
          id: currentLocalDiagramId,
          expectedUpdatedAt: localDiagramRevision,
          code,
          config: mermaidConfig,
        });
      } else {
        const defaultTitle = currentFileName.replace(/\.[^.]+$/, '') || 'Untitled Diagram';
        const titleInput = window.prompt('Local diagram title:', defaultTitle);
        if (titleInput === null) return null;
        const description = window.prompt('Description (optional):', '') ?? '';
        const tagsInput = window.prompt('Tags (comma separated, optional):', '') ?? '';
        saved = await saveLocalDiagram({
          title: titleInput.trim() || defaultTitle,
          description: description.trim(),
          tags: tagsInput.split(',').map((item) => item.trim()).filter(Boolean),
          code,
          config: mermaidConfig,
        });
      }
    } catch (error) {
      if (error instanceof LocalDiagramConflictError) {
        commitDraft(finishLibrarySave(readDraft(), submitted, forceCopy, null));
      }
      throw error;
    }

    commitDraft(finishLibrarySave(readDraft(), submitted, forceCopy, {
      id: saved.id, updatedAt: saved.updatedAt, fileName: titleToFileName(saved.title),
    }));

    return saved;
  };

  const handleLocalDiagramDeleted = (id: string) => {
    commitDraft(unlinkDocument(readDraft(), id));
  };

  const handlePublishToGallery = async () => {
    // Read once: the editor may hold text newer than the last render.
    const { code, mermaidConfig, currentFileName } = readDraft();
    if (!code.trim()) {
      reportStatus('Cannot publish an empty diagram');
      return;
    }

    const defaultTitle = currentFileName.replace(/\.[^.]+$/, '') || 'Untitled Diagram';
    const titleInput = window.prompt('Gallery title:', defaultTitle);
    if (titleInput === null) return;

    const descriptionInput = window.prompt('Description (optional):', '') ?? '';
    const tagsInput = window.prompt('Tags (comma separated, optional):', '') ?? '';

    const title = titleInput.trim() || defaultTitle;
    const description = descriptionInput.trim();
    const tags = tagsInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const guard = captureEditor();
    const isCurrent = () => guard.isCurrentNavigation() && guard.isCurrentDocument();
    setIsPublishingToGallery(true);
    try {
      const result = await publishDiagramToGallery({
        title,
        description,
        tags,
        code,
        config: mermaidConfig,
      });

      if (!isCurrent()) return;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(result.shareUrl);
          if (!isCurrent()) return;
          reportStatus('Published to gallery. Link copied');
        } else {
          throw new Error('Clipboard unavailable');
        }
      } catch {
        if (!isCurrent()) return;
        window.prompt('Diagram published. Copy this link:', result.shareUrl);
        reportStatus('Published to gallery');
      }

      navigateToGallery();
    } catch (err: unknown) {
      if (isCurrent()) reportStatus(err instanceof Error ? err.message : 'Failed to publish');
    } finally {
      setIsPublishingToGallery(false);
    }
  };

  return {
    ...files, isPublishingToGallery, handlePublishToGallery, handleOpenTemplate, handleReuseDiagram, handleCodeChange,
    handleMermaidConfigChange, handleLoadFromLocalLibrary, handleSaveToLocalLibrary, handleLocalDiagramDeleted,
  };
}
