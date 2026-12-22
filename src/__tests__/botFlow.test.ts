import { STARTERS, checkFlow, dayLabel, layout, listBoxText, newStep, outputsOf, setOut, simAnswer, simRun, type SimState } from '@/lib/botFlow';
import type { Flow } from '@/services/bots';

const fresh = (): SimState => ({ step: null, wait: null, vars: { _name: 'Asha Rao', _number: '919000000000' }, ended: true });

describe('bot flow', () => {
  it('runs the webinar starter: button, email retry, then the end', () => {
    const { flow } = STARTERS.find((s) => s.key === 'webinar')!.build();
    let r = simRun(flow, fresh(), flow.start);
    expect(r.out[0].text).toContain('Asha');
    expect(r.out[0].buttons).toEqual(['Yes, register me', 'Not now']);
    r = simAnswer(flow, r.st, 'yes, register me');
    expect(r.out.at(-1)?.text).toContain('email');
    r = simAnswer(flow, r.st, 'not-an-email');
    expect(r.out[0].text).toContain('doesn’t look like an email');
    r = simAnswer(flow, r.st, 'asha@example.com');
    expect(r.st.vars.email).toBe('asha@example.com');
    expect(r.st.ended).toBe(true);
  });

  it('takes the wrong-answer path after the allowed attempts', () => {
    const { flow } = STARTERS.find((s) => s.key === 'webinar')!.build();
    let r = simRun(flow, fresh(), flow.start);
    r = simAnswer(flow, r.st, 'Yes, register me');
    r = simAnswer(flow, r.st, 'x');
    r = simAnswer(flow, r.st, 'y');
    expect(r.out.some((b) => b.text.includes('Reply WEBINAR'))).toBe(true);
  });

  it('connects outputs and lays steps out in columns', () => {
    const f: Flow = { start: null, steps: {} };
    const a = newStep('message', f);
    f.steps[a.id] = a;
    f.start = a.id;
    const b = newStep('question', f);
    f.steps[b.id] = b;
    f.steps[a.id] = setOut(a, outputsOf(a)[0].key, b.id);
    expect(layout(f).col[b.id]).toBe(1);
  });

  it('blocks publishing an empty message', () => {
    const f: Flow = { start: null, steps: {} };
    const a = newStep('message', f);
    f.steps[a.id] = a;
    f.start = a.id;
    const issues = checkFlow(f, { keywords: [{ id: 'k', match: 'is', words: ['hi'] }], fallback: false, fallbackEvery: 0, anyMessage: false });
    expect(issues.some((i) => i.level === 'error')).toBe(true);
  });
});

describe('CRM field publish check', () => {
  const trig = { keywords: [{ id: 'k', match: 'is' as const, words: ['hi'] }], fallback: false, fallbackEvery: 0, anyMessage: false };
  const build = () => {
    const f: Flow = { start: null, steps: {} };
    const a = newStep('action', f) as any;
    a.items = [{ id: 'x', kind: 'crm_field', key: 'Lead status', value: 'hot' }];
    f.steps[a.id] = a;
    f.start = a.id;
    return f;
  };
  it('flags a CRM field the CRM does not have', () => {
    const issues = checkFlow(build(), trig, ['city', 'lead_name']);
    expect(issues.some((i) => i.level === 'error' && /no field called/.test(i.text))).toBe(true);
  });
  it('accepts a field that exists, by name or slug', () => {
    expect(checkFlow(build(), trig, ['lead_status']).some((i) => /no field called/.test(i.text))).toBe(false);
    expect(checkFlow(build(), trig, ['Lead status']).some((i) => /no field called/.test(i.text))).toBe(false);
  });
  it('does not flag anything while the field list is still loading', () => {
    expect(checkFlow(build(), trig, undefined).some((i) => /no field called/.test(i.text))).toBe(false);
  });
});

describe('bot flow preview state', () => {
  it('keeps going after a button tap on the welcome menu', () => {
    const { flow } = STARTERS.find((s) => s.key === 'welcome')!.build();
    let r = simRun(flow, fresh(), flow.start);
    expect(r.st.ended).toBe(false);
    r = simAnswer(flow, r.st, 'Talk to us');
    expect(r.out.some((b) => b.text.includes('Handed over'))).toBe(true);
  });
});

describe('trigger connected to several steps', () => {
  it('adds, lists and removes extra connections', () => {
    const { setTriggerOut, triggerTargets, entryPoints } = jest.requireActual('@/lib/botFlow');
    let t: { more?: string[] } & Record<string, unknown> = { id: 't1', kind: 'keyword', next: 'a', words: ['hi'] };
    t = setTriggerOut(t, 'more:new', 'b');
    t = setTriggerOut(t, 'more:new', 'c');
    expect(triggerTargets(t).map((x: { next: string }) => x.next)).toEqual(['a', 'b', 'c']);
    expect(entryPoints({ start: 'a', steps: {}, triggers: [t] })).toEqual(['a', 'b', 'c']);
    t = setTriggerOut(t, 'more:0', null);
    expect(t.more).toEqual(['c']);
  });
});

describe('choices without a title', () => {
  const q = (titles: string[]) => {
    const s = newStep('question', { start: null, steps: {} });
    const step = { ...s, name: 'Pick a service', text: 'What would you like?', kind: 'choice' as const, choices: titles.map((title, i) => ({ id: `c${i}`, title, next: null })) };
    const flow = { start: step.id, steps: { [step.id]: step }, triggers: [{ id: 't1', kind: 'keyword', words: ['hi'], next: step.id }] } as unknown as Flow;
    return checkFlow(flow, { keywords: [], fallback: false, anyMessage: false } as never);
  };
  it('blocks publishing when a choice has no title, and names the step', () => {
    const errs = q(['', '  ']).filter((i) => i.level === 'error');
    expect(errs.map((e) => e.text).join(' ')).toMatch(/“Pick a service” has 2 choices without a title/);
    expect(q(['Haircut', '']).filter((i) => i.level === 'error')[0].text).toMatch(/has a choice without a title/);
  });
  it('lets titled choices through', () => {
    expect(q(['Haircut', 'Facial']).filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe('keyword box shared by the card and the side panel', () => {
  it('keeps what is being typed while it still means the saved words', () => {
    expect(listBoxText('hi, hello, ', ['hi', 'hello'])).toBe('hi, hello, ');
    expect(listBoxText('', [])).toBe('');
  });
  it('shows the saved words when they were changed somewhere else', () => {
    expect(listBoxText('', ['hi', 'menu'])).toBe('hi, menu');
    expect(listBoxText('hi', ['hi', 'menu'])).toBe('hi, menu');
    expect(listBoxText('hi, menu', [])).toBe('');
  });
  it('treats a pattern as one piece, commas and all', () => {
    expect(listBoxText('a{1,2} ', ['a{1,2}'], true)).toBe('a{1,2} ');
    expect(listBoxText('', ['a{1,2}'], true)).toBe('a{1,2}');
  });
});

describe('day shown in Recent activity', () => {
  const now = new Date(2026, 11, 21, 10, 0);
  it('says Today, Yesterday, then the date', () => {
    expect(dayLabel(new Date(2026, 11, 21, 0, 5), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 11, 20, 23, 55), now)).toBe('Yesterday');
    expect(dayLabel(new Date(2026, 11, 19, 12, 0), now)).toBe('19 Dec');
    expect(dayLabel(new Date(2025, 11, 31, 12, 0), now)).toBe('31 Dec 2025');
  });
});
