import { STARTERS, checkFlow, layout, newStep, outputsOf, setOut, simAnswer, simRun, type SimState } from '@/lib/botFlow';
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
