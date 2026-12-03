import { useCallback, useEffect, useState } from 'react';

const buttonClass = 'w-7 h-7 rounded text-sm text-slate-700 hover:bg-slate-100';
const activeClass = 'bg-indigo-100 text-indigo-700 hover:bg-indigo-100';

export default function RichTextToolbar({ editorRef, onFormat, extended = false }) {
  const [active, setActive] = useState({ bold: false, italic: false, underline: false });

  // Reflects the format at the current cursor/selection so a toggled style
  // (e.g. Bold) visibly stays "on" while the user keeps typing, instead of
  // looking like a one-off action with no lasting state.
  const refreshActive = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sel = document.getSelection();
    if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;
    setActive({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
    });
  }, [editorRef]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.addEventListener('keyup', refreshActive);
    el.addEventListener('mouseup', refreshActive);
    el.addEventListener('focus', refreshActive);
    document.addEventListener('selectionchange', refreshActive);
    return () => {
      el.removeEventListener('keyup', refreshActive);
      el.removeEventListener('mouseup', refreshActive);
      el.removeEventListener('focus', refreshActive);
      document.removeEventListener('selectionchange', refreshActive);
    };
  }, [editorRef, refreshActive]);

  function applyFormat(command, value) {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, value);
    onFormat();
    refreshActive();
  }

  return (
    <div className="flex items-center gap-1 mb-1.5">
      <button type="button" title="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat('bold')} data-testid="rich-text-toolbar-bold-button" className={`${buttonClass} font-bold ${active.bold ? activeClass : ''}`}>B</button>
      <button type="button" title="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat('italic')} data-testid="rich-text-toolbar-italic-button" className={`${buttonClass} italic ${active.italic ? activeClass : ''}`}>I</button>
      <button type="button" title="Underline" onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat('underline')} data-testid="rich-text-toolbar-underline-button" className={`${buttonClass} underline ${active.underline ? activeClass : ''}`}>U</button>
      <div className="w-px h-4 bg-slate-200 mx-1" />
      <button type="button" title="Smaller text" onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat('fontSize', '2')} data-testid="rich-text-toolbar-smaller-button" className={`${buttonClass} text-xs`}>A-</button>
      <button type="button" title="Larger text" onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat('fontSize', '5')} data-testid="rich-text-toolbar-larger-button" className={`${buttonClass} text-base`}>A+</button>
      {extended && (
        <>
          <div className="w-px h-4 bg-slate-200 mx-1" />
          <button type="button" title="Bulleted list" onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat('insertUnorderedList')} data-testid="rich-text-toolbar-bullets-button" className={buttonClass}>•≡</button>
          <button type="button" title="Numbered list" onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat('insertOrderedList')} data-testid="rich-text-toolbar-numbers-button" className={`${buttonClass} text-xs`}>1.</button>
          <button type="button" title="Add link" onMouseDown={(e) => e.preventDefault()} onClick={() => {
            const url = window.prompt('Link address (https://…)');
            if (url && /^(https?:\/\/|mailto:|tel:)/i.test(url.trim())) applyFormat('createLink', url.trim());
          }} data-testid="rich-text-toolbar-link-button" className={buttonClass}>🔗</button>
          <button type="button" title="Clear formatting" onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat('removeFormat')} data-testid="rich-text-toolbar-clear-button" className={`${buttonClass} text-xs`}>Tx</button>
        </>
      )}
    </div>
  );
}
