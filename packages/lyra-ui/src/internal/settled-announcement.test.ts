import { expect } from '@open-wc/testing';
import { SettledAnnouncements } from './settled-announcement.js';

describe('SettledAnnouncements', () => {
  it('speaks once per key, after the outermost event, from the state at that moment', () => {
    const heard: string[] = [];
    const settled = new SettledAnnouncements((message) => heard.push(message));
    let value = 0;
    const change = (next: number, listener?: () => void): void => {
      value = next;
      settled.after('value', () => listener?.(), () => `value ${value}`);
    };
    change(1, () => change(2, () => change(3)));
    expect(heard).to.deep.equal(['value 3']);
    change(4, () => settled.after('other', () => {}, () => 'other'));
    expect(heard).to.deep.equal(['value 3', 'other', 'value 4']);
  });

  it('stays silent for an undefined message and speaks again after an event that throws', () => {
    const heard: string[] = [];
    const settled = new SettledAnnouncements((message) => heard.push(message));
    settled.after('value', () => {}, () => undefined);
    expect(() => settled.after('value', () => { throw new Error('stop'); }, () => 'lost')).to.throw('stop');
    settled.after('value', () => {}, () => 'next');
    expect(heard).to.deep.equal(['next']);
  });
});
