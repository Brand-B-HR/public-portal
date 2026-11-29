import { render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';

import DemoLink from '@/components/landing/DemoLink';
import DemoRequestProvider from '@/components/landing/DemoRequestProvider';
import { isPhoneNumber } from '@/lib/demo-request';

describe('isPhoneNumber', () => {
  it('accepts the usual ways of writing a number', () => {
    for (const value of ['0771234567', '+94 77 123 4567', '(011) 234-5678']) {
      expect(isPhoneNumber(value)).toBe(true);
    }
  });

  it('rejects too few or too many digits, and words', () => {
    for (const value of ['', '123', '1234567890123456', 'call 0771234567']) {
      expect(isPhoneNumber(value)).toBe(false);
    }
  });
});

describe('Request a demo', () => {
  const fetchMock = vi.fn();
  const dialogElement = HTMLDialogElement.prototype;
  const original = { showModal: dialogElement.showModal, close: dialogElement.close };

  // jsdom has the element but not its methods.
  beforeAll(() => {
    dialogElement.showModal = function () {
      this.open = true;
    };
    dialogElement.close = function () {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
  });
  afterAll(() => Object.assign(dialogElement, original));

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'https://api.example.test/');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({ ok: true, status: 202 });
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const renderLink = () =>
    render(
      <DemoRequestProvider>
        <DemoLink className="x" />
      </DemoRequestProvider>,
    );

  const openForm = async (user: UserEvent) => {
    await user.click(screen.getByRole('link', { name: 'Request a demo' }));
    return screen.getByRole('dialog', { name: 'Request a demo' });
  };

  const fill = async (user: UserEvent, dialog: HTMLElement, phone = '+94 77 123 4567') => {
    await user.type(within(dialog).getByLabelText('Full name'), ' Nimal Perera ');
    await user.type(within(dialog).getByLabelText('Work email'), 'nimal@example.com');
    await user.type(within(dialog).getByLabelText('Phone number'), phone);
  };

  const send = (user: UserEvent) => user.click(screen.getByRole('button', { name: 'Send request' }));

  it('asks only for contact details and an optional message', async () => {
    const user = userEvent.setup();
    renderLink();
    const dialog = await openForm(user);

    expect(within(dialog).getByLabelText('Full name')).toBeRequired();
    expect(within(dialog).getByLabelText('Work email')).toBeRequired();
    expect(within(dialog).getByLabelText('Phone number')).toBeRequired();
    expect(within(dialog).getByLabelText(/Preferred date\/time or message/)).not.toBeRequired();
    expect(within(dialog).queryByLabelText(/company|employees/i)).not.toBeInTheDocument();
  });

  it('sends the details to the API and confirms', async () => {
    const user = userEvent.setup();
    renderLink();
    await fill(user, await openForm(user));
    await send(user);

    expect(await screen.findByRole('status')).toHaveTextContent('your request is in');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example.test/api/public/demo-requests');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      fullName: 'Nimal Perera',
      email: 'nimal@example.com',
      phoneNumber: '+94 77 123 4567',
      message: '',
      website: '',
    });

    // The next opening is a blank form.
    await user.click(screen.getByRole('button', { name: 'Done' }));
    const dialog = await openForm(user);
    expect(within(dialog).getByLabelText('Full name')).toHaveValue('');
  });

  it('keeps what was typed when closed without sending', async () => {
    const user = userEvent.setup();
    renderLink();
    await fill(user, await openForm(user));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const dialog = await openForm(user);
    expect(within(dialog).getByLabelText('Work email')).toHaveValue('nimal@example.com');
  });

  it('does not send an unusable phone number', async () => {
    const user = userEvent.setup();
    renderLink();
    await fill(user, await openForm(user), '123');
    await send(user);

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid phone number');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the form and offers email when sending fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    renderLink();
    await fill(user, await openForm(user));
    await send(user);

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('link').getAttribute('href')).toMatch(/^mailto:/);
    expect(screen.getByLabelText('Work email')).toHaveValue('nimal@example.com');
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled();
  });

  it('asks the visitor to wait when rate limited', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429 });
    const user = userEvent.setup();
    renderLink();
    await fill(user, await openForm(user));
    await send(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('wait a minute');
  });

  it('stays an email link when there is no API', () => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', '');
    renderLink();

    const link = screen.getByRole('link', { name: 'Request a demo' });
    expect(link.getAttribute('href')).toMatch(/^mailto:/);
    expect(link).not.toHaveAttribute('aria-haspopup');
  });
});
