import { LyraVirtualList } from '../src/components/lr-virtual-list.js';
import type { LyraVirtualList as ClassList } from '../src/components/layout/virtual-list/virtual-list.class.js';
import type { LyraVirtualListSource } from '../src/lyra.js';

interface Message { id: number; subject: string }

const list: ClassList<Message> = new LyraVirtualList<Message>();
list.items = [{ id: 1, subject: 'Hello' }];
const source: LyraVirtualListSource<Message> = { count: 1, itemAt: () => ({ id: 2, subject: 'World' }) };
list.source = source;
list.keyFunction = message => message.id;
list.renderItem = (message, index) => message.subject + index.toFixed();
list.addEventListener('lr-visible-range-change', event => {
  // @ts-expect-error Range events carry indices, not item data.
  void event.detail.subject;
});
// @ts-expect-error The array contains a different item type.
list.items = [123];
// @ts-expect-error An indexed source must return Message.
list.source = { count: 1, itemAt: () => false };
// @ts-expect-error A numeric-only renderer cannot consume Message.
list.renderItem = (item: number) => item.toFixed();

const plain: LyraVirtualList = document.createElement('lr-virtual-list');
plain.items = [false, 'ok', 123];
plain.renderItem = item => {
  // @ts-expect-error Untyped rows still require narrowing.
  return item.subject;
};
const maybeItems = new LyraVirtualList<Message | undefined>();
maybeItems.items = [undefined];
maybeItems.keyFunction = (item, index) => item?.id ?? index;
