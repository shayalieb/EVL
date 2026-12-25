import { HELP_ARTICLES_FLAT } from './helpArticles';

// Which Help Center article explains the page you are on. First match wins, so more specific paths come first.
const PAGE_HELP = [
  [/^\/events\/[^/]+\/stage-plot/, 'stage-plot'],
  [/^\/events\/[^/]+\/set-lists/, 'set-lists'],
  [/^\/events\/[^/]+\/run-of-show/, 'run-of-show'],
  [/^\/events\/(?!new$)[^/]+/, 'event-roster'],
  [/^\/events/, 'bookings-vs-events'],
  [/^\/bookings\/(?!new$)[^/]+/, 'proposals'],
  [/^\/bookings/, 'bookings-vs-events'],
  [/^\/stage-plot-library/, 'stage-plot'],
  [/^\/set-lists/, 'set-lists'],
  [/^\/run-of-show-library/, 'run-of-show'],
  [/^\/home/, 'dashboard'],
  [/^\/contractors/, 'add-contractor'],
  [/^\/clients/, 'clients-venues'],
  [/^\/venues/, 'clients-venues'],
  [/^\/offerings/, 'offerings-basics'],
  [/^\/financials/, 'financials-overview'],
  [/^\/settlements/, 'settlements'],
  [/^\/inbox/, 'shared-inbox'],
  [/^\/reminders/, 'reminders'],
  [/^\/email-templates/, 'email-templates'],
  [/^\/import/, 'migration-center'],
  [/^\/settings/, 'setup'],
];

export function helpArticleForPath(pathname) {
  const hit = PAGE_HELP.find(([pattern]) => pattern.test(pathname));
  return hit ? HELP_ARTICLES_FLAT.find((article) => article.id === hit[1]) || null : null;
}
