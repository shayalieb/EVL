import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import HelpArticleContent from './HelpArticleContent';

// The Help Center article for the page you are on, in a side panel so you never lose your place.
export default function PageHelpDrawer({ article, onClose }) {
  useEffect(() => {
    if (!article) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [article, onClose]);
  if (!article) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" data-testid="page-help-drawer">
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <aside role="dialog" aria-label={`Help: ${article.title}`} className="relative flex h-full w-full max-w-md flex-col bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">Help for this page</div>
            <h2 className="mt-0.5 text-lg font-bold text-slate-800">{article.title}</h2>
            {article.summary && <p className="mt-1 text-sm text-slate-500">{article.summary}</p>}
          </div>
          <button type="button" onClick={onClose} data-testid="page-help-close-button" aria-label="Close help" className="min-h-9 min-w-9 rounded-lg text-slate-500 hover:bg-slate-100">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <HelpArticleContent blocks={article.blocks} />
        </div>
        <div className="border-t border-slate-200 px-5 py-3 text-sm">
          <Link to={`/help?article=${encodeURIComponent(article.id)}`} onClick={onClose} data-testid="page-help-full-link" className="font-semibold text-indigo-600 hover:underline">Browse all help articles →</Link>
        </div>
      </aside>
    </div>
  );
}
