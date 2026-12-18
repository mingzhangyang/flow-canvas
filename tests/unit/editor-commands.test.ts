import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdit, createEditorCommands, type EditorCommand } from '../../src/editor/commands';
import { createEditBuffer } from '../../src/editor/edit-buffer';

const undo: EditorCommand = { kind: 'undo' };
const redo: EditorCommand = { kind: 'redo' };

test('a command runs at once when an editor is bound', () => {
  const commands = createEditorCommands();
  const seen: EditorCommand[] = [];
  const unbind = commands.bind((command) => seen.push(command));
  assert.equal(commands.bound, true);
  commands.run(undo);
  assert.deepEqual(seen, [undo]);
  unbind();
  assert.equal(commands.bound, false);
});

test('with no editor, the latest command waits and runs once on bind', () => {
  const commands = createEditorCommands();
  commands.run(undo);
  commands.run(redo);
  const seen: EditorCommand[] = [];
  const unbind = commands.bind((command) => seen.push(command));
  assert.deepEqual(seen, [redo]);
  unbind();
  const later: EditorCommand[] = [];
  commands.bind((command) => later.push(command));
  assert.deepEqual(later, []);
});

test('an old editor unbinding does not remove a newer one', () => {
  const commands = createEditorCommands();
  const seen: string[] = [];
  const unbindOld = commands.bind(() => seen.push('old'));
  commands.bind(() => seen.push('new'));
  unbindOld();
  commands.run(undo);
  assert.deepEqual(seen, ['new']);
});

function fakeEditor() {
  let text = 'flowchart TD';
  const commits: string[] = [];
  const timers: Array<() => void> = [];
  const buffer = createEditBuffer((value) => commits.push(value), {
    later: (run) => { timers.push(run); return () => {}; },
  });
  return {
    commits,
    buffer,
    type(value: string) {
      text += value;
      buffer.edit(() => text);
    },
    insert(value: string) {
      text += value;
      buffer.edit(() => text);
    },
  };
}

test('typed text is committed before the edit, and the edit right after it', () => {
  const editor = fakeEditor();
  editor.type('\n  A');
  assert.deepEqual(editor.commits, []);
  applyEdit(editor.buffer, () => {
    // The typed text is already in the document model when the edit runs.
    assert.deepEqual(editor.commits, ['flowchart TD\n  A']);
    editor.insert('\n  N1[Label]');
  });
  assert.deepEqual(editor.commits, ['flowchart TD\n  A', 'flowchart TD\n  A\n  N1[Label]']);
  assert.equal(editor.buffer.pending, false);
});

test('with nothing pending, only the edit is committed', () => {
  const editor = fakeEditor();
  applyEdit(editor.buffer, () => editor.insert('\n  B'));
  assert.deepEqual(editor.commits, ['flowchart TD\n  B']);
  applyEdit(editor.buffer, () => {});
  assert.deepEqual(editor.commits, ['flowchart TD\n  B']);
});
