import { sweepIconCentring } from '../test/icon-centring.js';

sweepIconCentring('layout', 7, [
  () => import('./components/layout/app-rail/app-rail-item.stories.js'),
  () => import('./components/layout/app-rail/app-rail.stories.js'),
  () => import('./components/layout/carousel/carousel-item.stories.js'),
  () => import('./components/layout/carousel/carousel.stories.js'),
  () => import('./components/layout/command-palette/command-palette.stories.js'),
  () => import('./components/layout/page/page.stories.js'),
  () => import('./components/layout/scroller/scroller.stories.js'),
  () => import('./components/layout/tab-group/tab-group.stories.js'),
  () => import('./components/layout/tab-group/tab-panel.stories.js'),
  () => import('./components/layout/tab-group/tab.stories.js'),
  () => import('./components/layout/widget/widget.stories.js'),
  () => import('./components/layout/menu/dropdown-item.stories.js'),
  () => import('./components/layout/menu/menu-item.stories.js'),
  () => import('./components/layout/menu/menu-label.stories.js'),
  () => import('./components/layout/menu/menu.stories.js'),
  () => import('./components/layout/dock-panel/dock-panel.stories.js'),
  () => import('./components/layout/details/accordion-item.stories.js'),
  () => import('./components/layout/details/accordion.stories.js'),
  () => import('./components/layout/details/details.stories.js'),
]);
