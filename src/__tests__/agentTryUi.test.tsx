import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockColors = new Proxy({}, { get: () => '#888888' });
jest.mock('@/theme/ThemeProvider', () => ({ useTheme: () => ({ colors: mockColors, scheme: 'light' }) }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@/components/ui', () => {
  const { Text: T, Pressable, View } = jest.requireActual('react-native');
  return {
    Text: ({ children, ...p }: { children?: unknown }) => <T {...p}>{children as string}</T>,
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"><T>{title}</T></Pressable>,
    Card: ({ children }: { children?: unknown }) => <View>{children as never}</View>,
    Row: ({ children }: { children?: unknown }) => <View>{children as never}</View>,
  };
});
const mockTest = jest.fn();
jest.mock('@/services/agents', () => ({ TOOL_INFO: {}, testAgent: (...a: unknown[]) => mockTest(...a) }));

import { TryPanel } from '@/components/agents/TryPanel';

const agent = { id: 'a1', name: 'Riya', greeting: 'Hi! How can I help?', skills: {}, guardrails: {} } as never;

it('practice chat: greeting, a customer message and the reply show as chat bubbles', async () => {
  mockTest.mockResolvedValueOnce({ reply: 'Fees are Rs 2,999.', knowledge: [], actions: [] });
  await render(<TryPanel channelId="c1" agent={agent} aiReady />);
  expect(screen.getByText('Riya')).toBeTruthy();
  expect(screen.getByText('Hi! How can I help?')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Message as a customer'), 'What are the fees?');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText('Fees are Rs 2,999.');
  expect(screen.getByText('What are the fees?')).toBeTruthy();
});

it('practice chat: a failed reply offers Try again and does not send twice', async () => {
  mockTest.mockRejectedValueOnce(new Error('No connection.'));
  mockTest.mockResolvedValueOnce({ reply: 'Open 10 to 7.', knowledge: [], actions: [] });
  await render(<TryPanel channelId="c1" agent={agent} aiReady />);
  await fireEvent.changeText(screen.getByLabelText('Message as a customer'), 'Timings?');
  await fireEvent.press(screen.getByLabelText('Send'));
  await screen.findByText(/Couldn’t get a reply/);
  await fireEvent.press(screen.getByText('Try again'));
  await screen.findByText('Open 10 to 7.');
  await waitFor(() => expect(screen.getAllByText('Timings?')).toHaveLength(1));
});
