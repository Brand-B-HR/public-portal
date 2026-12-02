import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import CareersContent from '@/app/careers/CareersContent';
import { CareersError, CareersPage } from '@/lib/careers';

const searchParams = { current: new URLSearchParams() };

vi.mock('next/navigation', () => ({
  useSearchParams: () => searchParams.current,
}));

const fetchCareersPage = vi.fn();

vi.mock('@/lib/careers', async () => {
  const actual = await vi.importActual<typeof import('@/lib/careers')>('@/lib/careers');
  return {
    ...actual,
    fetchCareersPage: (...args: unknown[]) => fetchCareersPage(...args),
  };
});

const page = (over: Partial<CareersPage> = {}): CareersPage => ({
  businessName: 'Acme Apparels',
  businessLogoUrl: null,
  careersSlug: 'acme-apparels',
  openings: [
    {
      slug: 'abc123',
      jobTitle: 'Senior Accountant',
      employmentType: 'Permanent',
      experienceLevel: '5_10',
      summary: 'Own the month-end close.',
      closesAt: null,
      publishedAt: '2026-11-01T00:00:00Z',
    },
  ],
  ...over,
});

describe('CareersContent', () => {
  beforeEach(() => {
    searchParams.current = new URLSearchParams('c=acme-apparels');
    fetchCareersPage.mockReset();
  });

  it('lists the roles a business is advertising', async () => {
    fetchCareersPage.mockResolvedValue(page());

    render(<CareersContent />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Careers at Acme Apparels' })).toBeInTheDocument();
    expect(screen.getByText('Senior Accountant')).toBeInTheDocument();
    expect(screen.getByText('Own the month-end close.')).toBeInTheDocument();
    expect(screen.getByText('5–10 years')).toBeInTheDocument();
  });

  it('links each role to the apply page by its slug', async () => {
    fetchCareersPage.mockResolvedValue(page());

    render(<CareersContent />);

    const link = await screen.findByRole('link', { name: /view & apply/i });
    // The shape is a contract with the API, which composes the same link when a business copies
    // one to print: a trailing-slash directory route, so it resolves on any static host.
    expect(link).toHaveAttribute('href', expect.stringContaining('/apply/?role=abc123'));
  });

  it('says so plainly when a business has nothing open', async () => {
    fetchCareersPage.mockResolvedValue(page({ openings: [] }));

    render(<CareersContent />);

    // An employer between campaigns still has a careers page, and a link in an email signature
    // should explain itself rather than look broken.
    expect(await screen.findByRole('heading', { name: 'No open roles right now' })).toBeInTheDocument();
    expect(screen.getByText(/isn.t hiring at the moment/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse other jobs' })).toHaveAttribute(
      'href',
      expect.stringContaining('/jobs/'),
    );
  });

  it('counts a single role in the singular', async () => {
    fetchCareersPage.mockResolvedValue(page());

    render(<CareersContent />);

    expect(await screen.findByText('1 open role')).toBeInTheDocument();
  });

  it('asks for the employer when the link carries none', async () => {
    searchParams.current = new URLSearchParams();

    render(<CareersContent />);

    expect(await screen.findByText(/missing the employer/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /couldn.t find this careers page/i })).toBeInTheDocument();
    expect(fetchCareersPage).not.toHaveBeenCalled();
  });

  it('reports an unknown employer rather than an empty page', async () => {
    fetchCareersPage.mockRejectedValue(
      new CareersError('notFound', "This link doesn't match an employer."),
    );

    render(<CareersContent />);

    expect(await screen.findByText("This link doesn't match an employer.")).toBeInTheDocument();
  });

  it('shows the employer logo when there is one', async () => {
    fetchCareersPage.mockResolvedValue(
      page({ businessLogoUrl: 'https://cdn.test/acme.png' }),
    );

    render(<CareersContent />);

    await screen.findByRole('heading', { level: 1, name: 'Careers at Acme Apparels' });
    // Decorative: the business is named in the heading right beside it.
    expect(document.querySelector('img[src="https://cdn.test/acme.png"]')).toHaveAttribute('alt', '');
  });

  it('falls back to the business initials when the logo fails to load', async () => {
    fetchCareersPage.mockResolvedValue(page({ businessLogoUrl: 'https://cdn.test/broken.png' }));

    render(<CareersContent />);

    await screen.findByRole('heading', { level: 1 });
    fireEvent.error(document.querySelector('img[src="https://cdn.test/broken.png"]')!);

    expect(await screen.findByText('AA')).toBeInTheDocument();
  });

  it('omits the summary for a role that has no description', async () => {
    fetchCareersPage.mockResolvedValue(
      page({
        openings: [{ ...page().openings[0], summary: null }],
      }),
    );

    render(<CareersContent />);

    await screen.findByText('Senior Accountant');
    expect(screen.queryByText('Own the month-end close.')).not.toBeInTheDocument();
  });

  it('offers a retry when the openings could not be loaded', async () => {
    fetchCareersPage
      .mockRejectedValueOnce(new CareersError('network', "We couldn't reach the job listings. Please try again."))
      .mockResolvedValueOnce(page());

    render(<CareersContent />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load the open roles/i);
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));

    expect(await screen.findByText('Senior Accountant')).toBeInTheDocument();
    expect(fetchCareersPage).toHaveBeenCalledTimes(2);
  });

  it('filters by job type and search once a business has several roles', async () => {
    const base = page().openings[0];
    fetchCareersPage.mockResolvedValue(
      page({
        openings: [
          { ...base, slug: 'a', jobTitle: 'Senior Accountant', employmentType: 'Permanent' },
          { ...base, slug: 'b', jobTitle: 'Store Assistant', employmentType: 'Contract', summary: 'Help customers.' },
          { ...base, slug: 'c', jobTitle: 'Payroll Officer', employmentType: 'Permanent', summary: 'Run payroll.' },
          { ...base, slug: 'd', jobTitle: 'Driver', employmentType: 'Contract', summary: 'Deliver orders.' },
        ],
      }),
    );

    render(<CareersContent />);

    // The first list is the roles; the second is the how-applying steps.
    const list = (await screen.findAllByRole('list'))[0];
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);

    await userEvent.click(screen.getByRole('button', { name: 'Contract' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Contract' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.type(screen.getByRole('searchbox'), 'driver');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText('Driver')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox'), 'zzz');
    await userEvent.click(await screen.findByRole('button', { name: 'Show all roles' }));
    expect(within(screen.getAllByRole('list')[0]).getAllByRole('listitem')).toHaveLength(4);
  });

  it('keeps a single role uncluttered: no search, filters or sort', async () => {
    fetchCareersPage.mockResolvedValue(page());

    render(<CareersContent />);

    await screen.findByText('Senior Accountant');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'All' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('copies the page link for sharing', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fetchCareersPage.mockResolvedValue(page());

    render(<CareersContent />);

    await userEvent.click(await screen.findByRole('button', { name: 'Copy link' }));

    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument();
  });
});
