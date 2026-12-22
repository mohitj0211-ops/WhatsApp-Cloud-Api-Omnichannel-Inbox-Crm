import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockColors = new Proxy({}, { get: () => '#888888' });
jest.mock('@/theme/ThemeProvider', () => ({ useTheme: () => ({ colors: mockColors }) }));
jest.mock('@/hooks/queries', () => ({
  useTemplates: () => ({ data: [], refetch: async () => ({ data: [{ name: 'visit_reminder', language: 'en', status: 'approved' }] }) }),
  useFields: () => ({ data: [] }), useTags: () => ({ data: [] }), useTeam: () => ({ data: [] }),
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/services/booking', () => ({ getBooking: (...a: unknown[]) => mockGetBooking(...a), saveBookingSettings: (...a: unknown[]) => mockSaveBooking(...a) }));
jest.mock('@/hooks/useDesktop', () => ({ useDesktop: () => true }));
jest.mock('@/stores/whatsapp', () => ({ useWhatsAppConfig: () => ({ channelId: 'c1' }) }));
jest.mock('@/components/ui', () => {
  const { Text: T, Pressable } = jest.requireActual('react-native');
  return {
    Text: ({ children, ...p }: { children?: unknown }) => <T {...p}>{children as string}</T>,
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"><T>{title}</T></Pressable>,
  };
});
jest.mock('@/components/bots/ConnectDrawer', () => ({ ConnectNotice: ({ text }: { text: string }) => { const { Text: T } = jest.requireActual('react-native'); return <T>{text}</T>; } }));
const mockGen = jest.fn();
jest.mock('@/services/bots', () => {
  class GenError extends Error { cannot: string[] = []; code: string; constructor(c: string, message: string) { super(message); this.code = c; } }
  return {
    GenError,
    generateBot: (...a: unknown[]) => mockGen(...a),
    createBot: jest.fn(async () => ({ id: 'b9' })),
    saveBot: jest.fn(async () => ({})),
    googleStatus: jest.fn(async () => ({ connected: true })),
  };
});
const mockGetBooking = jest.fn(), mockSaveBooking = jest.fn();
const mockOutline = jest.fn(), mockApprove = jest.fn();
const mockPlan = jest.fn(), mockExplain = jest.fn(), mockDraft = jest.fn(), mockSubmit = jest.fn(), mockSetup = jest.fn();
jest.mock('@/services/botChat', () => ({
  planBot: (...a: unknown[]) => mockPlan(...a), outlineBot: (...a: unknown[]) => mockOutline(...a), approvePlan: (...a: unknown[]) => mockApprove(...a), explainFlow: (...a: unknown[]) => mockExplain(...a), draftTemplate: (...a: unknown[]) => mockDraft(...a),
  submitTemplate: (...a: unknown[]) => mockSubmit(...a), ensureCrmSetup: (...a: unknown[]) => mockSetup(...a),
}));

import { BuildChat, getBotChat } from '@/components/bots/BuildChat';

jest.setTimeout(30000);
const T = { timeout: 10000 };

const flow = { start: 'hi', triggers: [{ id: 't', kind: 'keyword', words: ['hi'], next: 'hi' }], steps: { hi: { id: 'hi', type: 'message', items: [{ kind: 'text', text: 'Welcome' }], next: null } } } as never;
const result = (extra = {}) => ({ bot: { name: 'Salon bot', draft: flow }, summary: 'Books salon visits.', notes: [], warnings: [], todo: ['Fill in your prices'], cannot: ['Phone calls'], connect: [], does: ['Starts when someone writes “hi”.', 'Asks the service.'], templateNeeds: [], ...extra });

beforeEach(() => { jest.clearAllMocks(); mockSetup.mockResolvedValue({ fields: ['Visit Day'], tags: ['Booking'], failed: [] }); });

it('new bot: questions once, then the plan in numbered words; a typed change and a hand edit update it; the bot is built only on approval', async () => {
  mockPlan.mockResolvedValueOnce({ ready: false, understood: 'A salon booking bot', questions: [{ q: 'What are your timings?', options: ['10 am - 7 pm'] }], brief: '' });
  mockPlan.mockResolvedValueOnce({ ready: true, questions: [], understood: '', brief: '' });
  mockOutline.mockResolvedValueOnce({ title: 'Salon booking', steps: ['Greets and shows Book and Prices', 'Asks the day and time'], assumed: ['Haircut ₹300'], cannot: [], brief: '' });
  mockOutline.mockResolvedValueOnce({ title: 'Salon booking', steps: ['Greets and shows Book and Prices', 'Asks the day and time', 'Asks their city'], assumed: [], cannot: [], brief: '' });
  mockApprove.mockResolvedValueOnce({ steps: [], brief: 'I run a salon\n\nThe owner approved this plan…\n1. Greets' });
  mockGen.mockResolvedValueOnce(result());
  const created = jest.fn();
  await render(<BuildChat channelId="c1" name="" testNumbers={['919767610197']} onCreated={created} />);
  await fireEvent.changeText(screen.getByLabelText('Describe your bot'), 'I run a salon');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('1. What are your timings?', {}, T);
  await fireEvent.press(screen.getByText('10 am - 7 pm'));
  expect(screen.getByLabelText('Describe your bot').props.value).toBe('What are your timings: 10 am - 7 pm');
  await fireEvent.press(screen.getByLabelText('Send'));
  // the plan is shown; nothing is built
  await screen.findByText('Here’s the plan: Salon booking', {}, T);
  screen.getByText('Asks the day and time');
  screen.getByText('• Haircut ₹300');
  expect(mockPlan.mock.calls[1][1].map((t: { r: string }) => t.r)).toEqual(['user', 'assistant', 'user']);
  expect(mockOutline.mock.calls[0][2]).toEqual({});
  expect(mockGen).not.toHaveBeenCalled();
  // a typed message changes the plan (it is not built)
  await fireEvent.changeText(screen.getByLabelText('Describe your bot'), 'After the time, also ask their city');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('Here’s the updated plan: Salon booking', {}, T);
  expect(mockOutline.mock.calls[1][2]).toEqual({ plan: ['Greets and shows Book and Prices', 'Asks the day and time'], change: 'After the time, also ask their city' });
  expect(mockOutline.mock.calls[1][1].map((t: { r: string }) => t.r)).toEqual(['user', 'assistant', 'user']);
  screen.getByText(/Plan, version 1/);
  expect(mockGen).not.toHaveBeenCalled();
  // the owner edits a step by hand
  await fireEvent.press(screen.getByText('Edit the steps myself'));
  await fireEvent.changeText(screen.getByLabelText('Step 3'), 'Asks their city and area');
  await fireEvent.press(screen.getByText('Save my changes'));
  screen.getByText('Asks their city and area');
  // approval builds it, from exactly the steps on screen
  await fireEvent.press(screen.getByText('Approve and build the bot'));
  await waitFor(() => expect(created).toHaveBeenCalledWith('b9'), T);
  expect(mockApprove.mock.calls[0][2]).toEqual(['Greets and shows Book and Prices', 'Asks the day and time', 'Asks their city and area']);
  expect(mockGen.mock.calls[0][1]).toMatch(/approved this plan/);
  const saved = getBotChat('b9')!;
  expect(saved.at(-1)).toMatchObject({ kind: 'built', name: 'Salon booking', todo: ['Fill in your prices'], cannot: ['Phone calls'] });
  expect(saved.find((m) => m.from === 'ai' && m.kind === 'plan' && m.state === 'approved')).toBeTruthy();
  expect(getBotChat('new:c1')).toBeNull();
});

it('new bot: "approve" typed builds it; "try a new version" plans it afresh', async () => {
  mockPlan.mockResolvedValueOnce({ ready: true, questions: [], understood: '', brief: '' });
  mockOutline.mockResolvedValueOnce({ title: 'Gym leads', steps: ['Greets', 'Asks the goal'], assumed: [], cannot: [], brief: '' });
  mockOutline.mockResolvedValueOnce({ title: 'Gym leads', steps: ['Asks the goal first', 'Then greets by name'], assumed: [], cannot: [], brief: '' });
  mockApprove.mockResolvedValueOnce({ steps: [], brief: 'gym\napproved this plan' });
  mockGen.mockResolvedValueOnce(result());
  const created = jest.fn();
  await render(<BuildChat channelId="c2" onCreated={created} />);
  await fireEvent.changeText(screen.getByLabelText('Describe your bot'), 'Leads bot for my gym');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('Here’s the plan: Gym leads', {}, T);
  await fireEvent.changeText(screen.getByLabelText('Describe your bot'), 'Kindly try a new version of it');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('Then greets by name', {}, T);
  expect(mockOutline.mock.calls[1][2]).toMatchObject({ fresh: true });
  expect(mockGen).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Describe your bot'), 'Approve');
  await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => expect(created).toHaveBeenCalledWith('b9'), T);
  expect(mockApprove.mock.calls[0][2]).toEqual(['Asks the goal first', 'Then greets by name']);
});

it('new bot: no AI connected shows the plain connect notice', async () => {
  const { GenError } = jest.requireMock('@/services/bots');
  mockPlan.mockRejectedValueOnce(new GenError('no_ai', 'Connect an AI provider'));
  await render(<BuildChat channelId="c3" onCreated={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('Describe your bot'), 'A bot for my gym');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText(/Connect your AI key once/, {}, T);
});

it('in a bot: a message changes it with What changed + Undo; mockExplain; template only sent on tap; publish asks for a number', async () => {
  mockGen.mockResolvedValueOnce(result({ changes: { summary: 'Shorter welcome', added: [], removed: [], changed: [{ id: 'hi', label: 'Welcome' }] }, templateNeeds: [{ step: 'hi', why: 'It starts without the customer writing first', text: 'Welcome' }] }));
  const apply = jest.fn(), before = jest.fn(async () => {}), selfTest = jest.fn();
  const { GenError } = jest.requireMock('@/services/bots');
  const pub = jest.fn().mockRejectedValueOnce(new GenError('need_number', 'x')).mockResolvedValueOnce('Test mode is on.');
  await render(<BuildChat channelId="c1" botId="b1" flow={flow} onApply={apply} beforeAi={before} onPublishTest={pub} onTry={jest.fn()} onSelfTest={selfTest} onGoLive={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('Tell the AI what to change'), 'Make the welcome shorter');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('Changed “Welcome”', {}, T);
  expect(before).toHaveBeenCalled();
  expect(mockGen.mock.calls[0][3]).toBe('b1');
  expect(apply).toHaveBeenCalledTimes(1);
  screen.getByText('Added contact field “Visit Day”');
  screen.getByText('Not tested yet.');
  await fireEvent.press(screen.getByText('Undo this change'));
  expect(apply).toHaveBeenLastCalledWith(flow);
  await screen.findByText('Undone', {}, T);

  mockExplain.mockResolvedValueOnce({ bullets: ['Starts when someone writes “hi”.'], templateNeeds: [] });
  await fireEvent.press(screen.getAllByText('Explain my bot')[0]);
  await screen.findByText('• Starts when someone writes “hi”.', {}, T);
  await fireEvent.press(screen.getByText('See all 1 steps'));
  await fireEvent.press(screen.getByText('Ask in chat to change this'));
  expect(screen.getByLabelText('Tell the AI what to change').props.value).toBe('Change the step “Welcome”: ');

  mockDraft.mockResolvedValueOnce({ name: 'visit_reminder', category: 'UTILITY', language: 'en', body: 'Hi {{1}}, see you on {{2}}.', examples: { 1: 'Priya', 2: '20 Dec' }, buttons: ['Yes'], footer: '' });
  await fireEvent.changeText(screen.getByLabelText('Tell the AI what to change'), 'Write a template for a reminder one day before');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('Hi Priya, see you on 20 Dec.', {}, T);
  expect(mockDraft.mock.calls[0][1]).toBe('a reminder one day before');
  expect(mockSubmit).not.toHaveBeenCalled();
  mockSubmit.mockResolvedValueOnce({ name: 'visit_reminder', status: 'pending' });
  await fireEvent.press(screen.getByText('Send to WhatsApp for approval'));
  await screen.findByText('Waiting for WhatsApp’s approval', {}, T);
  expect(mockSubmit).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByText('Check again'));
  await screen.findByText('✓ Approved by WhatsApp', {}, T);

  await fireEvent.press(screen.getAllByText('Publish in Test mode')[0]);
  const box = await screen.findByLabelText('Your WhatsApp number', {}, T);
  await fireEvent.changeText(box, '98765 43210');
  await fireEvent.press(screen.getByText('Use this number'));
  await screen.findByText('Test mode is on.', {}, T);
  expect(pub).toHaveBeenLastCalledWith('919876543210');
  screen.getByText('Go live');
});

it('a Live bot: offers Publish changes (stays Live) and never says Test on my number', async () => {
  mockGen.mockResolvedValueOnce(result({ changes: { summary: 'x', added: [], removed: [], changed: [{ id: 'hi', label: 'Welcome' }] } }));
  const publish = jest.fn(), pub = jest.fn();
  await render(<BuildChat channelId="c1" botId="b2" flow={flow} onApply={jest.fn()} onPublishTest={pub} onPublish={publish} isLive status="Live" />);
  screen.getByText('Try it on my number first');
  expect(screen.queryByText('Publish in Test mode')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Tell the AI what to change'), 'Shorter welcome');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('Not live yet.', {}, T);
  expect(screen.queryByText('Test on my number')).toBeNull();
  await fireEvent.press(screen.getAllByText('Publish changes')[0]);
  expect(publish).toHaveBeenCalledTimes(1);
  expect(pub).not.toHaveBeenCalled();
});

it('asked-for booking reminders: one tap turns them on and keeps the rest of the reminder settings', async () => {
  mockGen.mockResolvedValueOnce(result({ changes: { summary: 'x', added: [{ id: 'bk', label: 'Your visit is confirmed for {{booking_date}} at {{booking_time}} ok' }], removed: [], changed: [] }, bookingReminders: { h24: true, h2: true }, todo: ['Turn on booking reminders (1 day before and 2 hours before) in Bookings → Reminders, and pick an approved template.'] }));
  mockGetBooking.mockResolvedValueOnce({ settings: { reminders: { h24: true, h2: false, text: 'Reminder', template: { name: 't1', lang: 'en', params: [] } } } });
  mockSaveBooking.mockResolvedValueOnce({});
  await render(<BuildChat channelId="c1" botId="b3" flow={flow} onApply={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('Tell the AI what to change'), 'Add booking with reminders a day and 2 hours before');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('Added “Your visit is confirmed for [booking date]…”', {}, T);
  await fireEvent.press(screen.getByText('Turn on reminders: 1 day and 2 hours before'));
  await screen.findByText('✓ Reminders on: 1 day before and 2 hours before', {}, T);
  expect(mockSaveBooking).toHaveBeenCalledWith('c1', { reminders: { h24: true, h2: true, text: 'Reminder', template: { name: 't1', lang: 'en', params: [] } } });
  expect(screen.queryByText(/• Turn on booking reminders/)).toBeNull();
});
