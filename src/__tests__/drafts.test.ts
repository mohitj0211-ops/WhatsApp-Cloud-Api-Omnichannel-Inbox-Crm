import { clearDraft, getDraft, setDraft } from '@/components/inbox/drafts';
import { kvFor } from '@/services/storage';

describe('unsent message drafts, per chat', () => {
  it('keeps what was typed for each chat on its own', () => {
    setDraft('A', 'c1', 'Hello there');
    setDraft('A', 'c2', 'Second chat');
    expect(getDraft('A', 'c1')).toBe('Hello there');
    expect(getDraft('A', 'c2')).toBe('Second chat');
    // Another account never sees it.
    expect(getDraft('B', 'c1')).toBe('');
  });

  it('is in the account storage, so a page refresh brings it back', () => {
    setDraft('A', 'c3', 'Still here after a refresh');
    expect(kvFor('A').getString('inbox.draft.c3')).toBe('Still here after a refresh');
  });

  it('is forgotten once the message is sent or the box is emptied', () => {
    setDraft('A', 'c4', 'To be sent');
    clearDraft('A', 'c4');
    expect(getDraft('A', 'c4')).toBe('');
    expect(kvFor('A').getString('inbox.draft.c4')).toBeUndefined();
    setDraft('A', 'c5', 'typed');
    setDraft('A', 'c5', '   ');
    expect(getDraft('A', 'c5')).toBe('');
  });
});
