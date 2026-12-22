import { fillExamples, friendlyLabel, intentOf, mergeAnswer, planIntentOf, tidySteps, stepsInOrder, templateAbout, testNumberOf } from '@/lib/buildChat';

describe('Build with AI chat helpers', () => {
  it('reads what a message asks for; anything else is a change', () => {
    expect(intentOf('Explain my bot')).toBe('explain');
    expect(intentOf('what does my bot do?')).toBe('explain');
    expect(intentOf('Write a WhatsApp template for a reminder one day before')).toBe('template');
    expect(intentOf('try it')).toBe('try');
    expect(intentOf('Publish in test mode')).toBe('publish_test');
    expect(intentOf('Test my bot')).toBe('selftest');
    expect(intentOf('Make the welcome shorter and explain prices')).toBe('change');
    expect(intentOf('welcome message mein hindi option add karo')).toBe('change');
  });
  it('reads a reply to the plan: approve, a fresh version, or a change', () => {
    for (const x of ['Approve', 'ok', 'Yes, looks good', 'go ahead', 'Build it', 'theek hai', 'haan bana do', 'Perfect!', 'ok approved please']) expect(planIntentOf(x)).toBe('approve');
    for (const x of ['Kindly try a new version of it', 'show me another plan', 'try again', 'naya version dikhao', 'a revamped version please']) expect(planIntentOf(x)).toBe('fresh');
    for (const x of ['Add a step to ask their city', 'build it with a Hindi option', 'ok but remove the price list', 'step 3 mein time bhi pucho', 'yes and also send it to my Google Sheet']) expect(planIntentOf(x)).toBe('change');
  });
  it('tidies steps the owner edited by hand', () => {
    expect(tidySteps(['1. Greets the customer ', '', 'Step 2: asks   the city', '  '])).toEqual(['Greets the customer', 'asks the city']);
  });
  it('takes the template wording out of the request', () => {
    expect(templateAbout('Write a template for: reminder before visit')).toBe('reminder before visit');
    expect(templateAbout('create whatsapp template')).toBe('');
  });
  it('shows example values in the template preview', () => {
    expect(fillExamples('Hi {{1}}, see you on {{2}}', { 1: 'Priya', 2: '20 Dec' })).toBe('Hi Priya, see you on 20 Dec');
    expect(fillExamples('Hi {{1}}', {})).toBe('Hi {{1}}');
  });
  it('turns a typed number into a test number', () => {
    expect(testNumberOf('98765 43210')).toBe('919876543210');
    expect(testNumberOf('+91 98765-43210')).toBe('919876543210');
    expect(testNumberOf('098765 43210')).toBe('919876543210');
    expect(testNumberOf('12345')).toBeNull();
  });
  it('merges tapped answers, one line per question', () => {
    let t = mergeAnswer('', 'What are your timings?', '10 am - 7 pm');
    t = mergeAnswer(t, 'Prices?', 'Haircut 300');
    t = mergeAnswer(t, 'What are your timings?', '9 am - 9 pm');
    expect(t).toBe('Prices: Haircut 300\nWhat are your timings: 9 am - 9 pm');
  });
  it('lists steps in the order a customer meets them, in plain words', () => {
    const rows = stepsInOrder({
      triggers: [{ next: 'hi' }],
      steps: {
        orphan: { type: 'delay', next: null },
        ask: { type: 'question', text: 'Your name?', next: 'ai' },
        hi: { type: 'message', items: [{ kind: 'text', text: 'Welcome!', buttons: [{ next: 'ask' }] }], next: null },
        ai: { type: 'action', name: 'Answer with AI', items: [{ kind: 'ai_reply' }], next: null },
      },
    });
    expect(rows.map((r) => r.label)).toEqual(['Welcome!', 'Your name?', 'Answer with AI', 'Waits']);
    expect(rows[2].ai).toBe(true);
    expect(rows[1].kind).toBe('Asks a question');
    const b = stepsInOrder({ triggers: [{ next: 'bk' }], steps: { bk: { type: 'booking', text: 'Pick a day', next: null, noSlots: 'full' }, full: { type: 'message', items: [{ kind: 'text', text: 'Fully booked' }] } } });
    expect(b.map((r) => r.kind)).toEqual(['Books a slot', 'Sends a message']);
  });
});

it('chip labels never cut mid-word or show raw placeholders', () => {
  expect(friendlyLabel('Your visit is confirmed for {{booking_date}} at {{booking_time}}, see you')).toBe('Your visit is confirmed for [booking date]…');
  expect(friendlyLabel('…confirmed for {{book')).not.toMatch(/\{\{/);
  expect(friendlyLabel('Welcome')).toBe('Welcome');
});
