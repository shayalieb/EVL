// True when something has been typed into a text box, text area or rich editor inside `root` and is still there.
// Used where a panel has no save step of its own to tell it (a half-written note or reply).
export function hasTypedContent(root) {
  if (!root) return false;
  for (const el of root.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="number"], [contenteditable="true"]')) {
    if (el.closest('[data-dirty-ignore]') || el.readOnly || el.disabled) continue;
    const text = el.isContentEditable ? el.innerText : el.value;
    if (String(text || '').trim()) return true;
  }
  return false;
}
