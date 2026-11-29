import { createRef, ref } from "lit/directives/ref.js";
import { LyraRating } from "../src/components/lr-rating.js";
import { LyraTabGroup } from "../src/components/layout/tab-group/tab-group.class.js";
import { LyraElement } from "../src/lyra.js";
import { LyraPage as RootLyraPage } from '../src/components/layout/page/page.class.js';
import { LyraDropdownItem } from "../src/components/layout/menu/dropdown-item.class.js";
import { LyraPage } from "../src/components/layout/page/page.class.js";

declare const page: LyraPage;
declare const rootPage: RootLyraPage;
declare const item: LyraDropdownItem;

const pageClick = function (this: LyraPage, event: MouseEvent): void {
  const current: LyraPage = this;
  const button: number = event.button;
  void current;
  void button;
};
page.addEventListener("click", pageClick);
page.removeEventListener("click", pageClick);

rootPage.addEventListener("click", (event) => {
  const mouse: MouseEvent = event;
  void mouse;
});

const itemFocus = function (this: LyraDropdownItem, event: FocusEvent): void {
  const current: LyraDropdownItem = this;
  const related: EventTarget | null = event.relatedTarget;
  void current;
  void related;
};
item.addEventListener("focus", itemFocus);
item.removeEventListener("focus", itemFocus);

page.addEventListener("lr-nav-toggle-request", (event) => {
  const open: boolean = event.detail.open;
  void open;
});

page.addEventListener("consumer-specific-event", (event) => {
  const fallback: Event = event;
  void fallback;
});

const rating = document.querySelector('lr-rating');
rating?.addEventListener('lr-change', function (event) {
  const component: LyraRating = this;
  const score: number = event.detail.value;
  // @ts-expect-error A rating change carries a numeric value.
  const invalid: string = event.detail.value;
  void [component, score, invalid];
});
const tabGroup = new LyraTabGroup();
tabGroup.removeEventListener('lr-tab-show', {
  handleEvent(event) {
    const name: string = event.detail.name;
    void name;
  },
}, { capture: true });

const ratingRef = createRef<LyraRating>();
ref(ratingRef);
ratingRef.value?.addEventListener('lr-change', { handleEvent(event) {
  event.detail.value.toFixed();
} }, { once: true });
document.createElement('lr-rating').removeEventListener('lr-change', null);
tabGroup.addEventListener('unknown-consumer-event', null);
new LyraElement().addEventListener('pointerdown', event => event.pointerId);
new LyraElement().removeEventListener('keydown', { handleEvent(event) { void event.key; } });

const controller = new AbortController();
const tabListener = {
  handleEvent(event: CustomEvent<{ name: string }>) { void event.detail.name; },
};
tabGroup.addEventListener('lr-tab-show', tabListener, { signal: controller.signal, once: true });
tabGroup.removeEventListener('lr-tab-show', tabListener, true);
// @ts-expect-error Listener removal only accepts capture options.
tabGroup.removeEventListener('lr-tab-show', tabListener, { once: true });

document.createElement('lr-rating').removeEventListener('lr-change', {
  handleEvent(event) {
    // @ts-expect-error Rating detail has a numeric value, not a tab name.
    void event.detail.name;
  },
});
tabGroup.addEventListener('consumer-tab-event', {
  handleEvent(event) {
    // @ts-expect-error Unknown event names retain the native Event fallback.
    void event.detail;
  },
});
