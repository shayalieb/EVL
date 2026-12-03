import { useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import RichTextToolbar from './ui/RichTextToolbar';

const surface = 'w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none overflow-auto';

// Display rules shared by the editor and the rendered note.
export const richNoteClass = '[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-indigo-600 [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-slate-200 [&_blockquote]:pl-3 [&_blockquote]:text-slate-500';

export function cleanNoteHtml(html) {
  return DOMPurify.sanitize(String(html || ''), {
    ALLOWED_TAGS: ['p', 'div', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'ul', 'ol', 'li', 'a', 'font', 'blockquote', 'h3', 'span'],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'size'],
  });
}

// A note's body: rich text when it has any, otherwise the plain text kept.
export function NoteBody({ note, className = '' }) {
  if (note.bodyHtml) {
    return <div className={`text-sm text-slate-700 break-words ${richNoteClass} ${className}`} dangerouslySetInnerHTML={{ __html: cleanNoteHtml(note.bodyHtml) }} />;
  }
  return <p className={`text-sm text-slate-700 whitespace-pre-wrap break-words ${className}`}>{note.body}</p>;
}

// Uncontrolled contentEditable: `initialHtml` seeds it, `resetKey` clears or
// reseeds it (after saving a note), and onChange reports html plus plain text.
export default function RichNoteEditor({ initialHtml = '', resetKey = 0, onChange, placeholder = '', testId, label = 'Note', minHeight = 72 }) {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) ref.current.innerHTML = cleanNoteHtml(initialHtml);
    // Reseed only when the caller asks (resetKey), not on every keystroke.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  function report() {
    const el = ref.current;
    if (!el) return;
    onChange?.(el.innerHTML, el.innerText.trim());
  }

  function onPaste(e) {
    // Paste as plain text so notes don't inherit styles from other pages.
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  }

  return (
    <div>
      <RichTextToolbar editorRef={ref} onFormat={report} extended />
      <div
        ref={ref}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-placeholder={placeholder}
        data-testid={testId}
        onInput={report}
        onPaste={onPaste}
        suppressContentEditableWarning
        style={{ minHeight }}
        className={`${surface} ${richNoteClass} empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400`}
      />
    </div>
  );
}
