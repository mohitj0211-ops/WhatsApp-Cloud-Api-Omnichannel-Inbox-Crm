import { hookAppOf, hookLinkProblem, linkIn, matchColumns, sampleFor } from '@/lib/integrations';

describe('other apps: links and sheet columns', () => {
  it('knows which app a webhook link belongs to', () => {
    expect(hookAppOf('https://connect.pabbly.com/workflow/sendwebhookdata/IjU3NjY')).toBe('pabbly');
    expect(hookAppOf('https://hooks.zapier.com/hooks/catch/123/abc/')).toBe('zapier');
    expect(hookAppOf('https://hook.eu1.make.com/xyz')).toBe('make');
    expect(hookAppOf('https://example.com/hook')).toBe('');
    expect(hookAppOf('not a link')).toBe('');
  });
  it('finds the link inside copied text', () => {
    expect(linkIn('Webhook URL: https://connect.pabbly.com/workflow/sendwebhookdata/ABC.')).toBe('https://connect.pabbly.com/workflow/sendwebhookdata/ABC');
    expect(linkIn('nothing here')).toBe('');
  });
  it('spots the app page pasted instead of the webhook link', () => {
    expect(hookLinkProblem('https://connect.pabbly.com/workflow/mapping/123', 'pabbly')).toMatch(/not the webhook link/);
    expect(hookLinkProblem('https://connect.pabbly.com/workflow/sendwebhookdata/123', 'pabbly')).toBe('');
    expect(hookLinkProblem('https://zapier.com/editor/123', 'zapier')).toMatch(/not the webhook link/);
    expect(hookLinkProblem('http://x.com', 'make')).toMatch(/https/);
  });
  it('matches step columns to the headings already in the sheet', () => {
    const cols = [{ col: 'Name', value: '{{name}}' }, { col: 'Phone', value: '{{phone}}' }, { col: 'City', value: '{{city}}' }, { col: 'Course', value: '{{course}}' }, { col: 'Date', value: '{{today}}' }];
    const out = matchColumns(cols, ['Full Name', 'Mobile Number', 'city', 'Timestamp']);
    expect(out.map((c) => c.col)).toEqual(['Full Name', 'Mobile Number', 'city', 'Course', 'Timestamp']);
    expect(out[1].value).toBe('{{phone}}');
    expect(matchColumns(cols, [])).toEqual(cols);
  });
  it('makes one sample value per field for a test send', () => {
    expect(sampleFor(['name', 'city', 'demo_date', 'course', '_x'])).toEqual({ city: 'Pune', demo_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), course: 'Sample course' });
  });
});
