export * from './retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js';
import { LyraRagEvalDashboard } from './retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('rag-eval-dashboard', {
  'lite-chart': () => import('./lr-lite-chart.js'),
  stat: () => import('./lr-stat.js'),
  empty: () => import('./lr-empty.js'),
});

defineElement('rag-eval-dashboard', LyraRagEvalDashboard);

