import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useReducer } from 'react';

import CareersContent from '@/app/careers/CareersContent';
import { CareersError, CareersPage, EMPTY_FACETS, JobQuery, isClosingSoon } from '@/lib/careers';

/**
 * A stand-in for the address bar. The page now keeps the search, the chips, the order and the page
 * number in the URL, so a test that clicks a chip is testing a navigation: the fake router writes
 * the new URL here and wakes the components reading it, the way Next's own router does.
 */
const searchParams = { current: new URLSearchParams() };
const reading = new Set<() => void>();

const replace = vi.fn((url: string) => {
  searchParams.current = new URLSearchParams(url.split('?')[1] ?? '');
  reading.forEach((wake) => wake());
});

vi.mock('next/navigation', () => ({
  useSearchParams: () => {
    const [, wake] = useReducer((n: number) => n + 1, 0);
    useEffect(() => {
      reading.add(wake);
      return () => {
        reading.delete(wake);
      };
    }, [wake]);
    return searchParams.current;
  },
  useRouter: () => ({ replace }),
  usePathname: () => '/careers/',
}));

const fetchCareersPage = vi.fn();

vi.mock('@/lib/careers', async () => {
  const actual = await vi.importActual<typeof import('@/lib/careers')>('@/lib/careers');
  return {
    ...actual,
    fetchCareersPage: (...args: unknown[]) => fetchCareersPage(...args),
  };
});

/**
 * A page as the server now answers: one page of roles, plus the counts the chips and the pager are
 * drawn from. `openings` alone is no longer enough to know how many roles an employer has open.
 */
const page = (over: Partial<CareersPage> = {}): CareersPage => {
  const built: CareersPage = {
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
    totalCount: 0,
    totalOpenCount: 0,
    page: 1,
    pageSize: 20,
    totalPages: 1,
    facets: EMPTY_FACETS,
    ...over,
  };

  // Unless a test says otherwise, every role it listed is a role that matched and is open, and
  // they all fit on the one page — the shape the server answers with for a small employer.
  const counted = over.totalCount ?? built.openings.length;

  return {
    ...built,
    totalCount: counted,
    totalOpenCount: over.totalOpenCount ?? counted,
    totalPages: over.totalPages ?? Math.max(1, Math.ceil(counted / built.pageSize)),
    facets: over.facets ?? facetsFor(built.openings),
  };
};

/** The facet counts a server would send back for exactly these roles, unfiltered. */
const facetsFor = (openings: CareersPage['openings']): CareersPage['facets'] => ({
  ...EMPTY_FACETS,
  employmentTypes: {
    allCount: openings.length,
    options: [...new Set(openings.map((o) => o.employmentType))].sort().map((value) => ({
      value,
      label: value,
      count: openings.filter((o) => o.employmentType === value).length,
    })),
  },
  closingSoonCount: openings.filter((o) => isClosingSoon(o.closesAt)).length,
  unfilteredCount: openings.length,
});

describe('CareersContent', () => {
  beforeEach(() => {
    searchParams.current = new URLSearchParams('c=acme-apparels');
    reading.clear();
    replace.mockClear();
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

  it('sends the job type and the search to the server and shows what comes back', async () => {
    const base = page().openings[0];
    const all = [
      { ...base, slug: 'a', jobTitle: 'Senior Accountant', employmentType: 'Permanent' },
      { ...base, slug: 'b', jobTitle: 'Store Assistant', employmentType: 'Contract', summary: 'Help customers.' },
      { ...base, slug: 'c', jobTitle: 'Payroll Officer', employmentType: 'Permanent', summary: 'Run payroll.' },
      { ...base, slug: 'd', jobTitle: 'Driver', employmentType: 'Contract', summary: 'Deliver orders.' },
    ];

    // Stands in for the server: it is the one that searches and filters now.
    fetchCareersPage.mockImplementation((_slug: string, query: JobQuery) => {
      const matching = all.filter(
        (o) =>
          (!query.employmentType || o.employmentType === query.employmentType) &&
          (!query.query || o.jobTitle.toLowerCase().includes(query.query.trim().toLowerCase())),
      );
      return Promise.resolve(
        page({
          openings: matching,
          totalCount: matching.length,
          totalOpenCount: all.length,
          facets: facetsFor(all),
        }),
      );
    });

    render(<CareersContent />);

    // The first list is the roles; the second is the how-applying steps.
    expect(within((await screen.findAllByRole('list'))[0]).getAllByRole('listitem')).toHaveLength(4);

    await userEvent.click(screen.getByRole('button', { name: 'Contract' }));
    await waitFor(() =>
      expect(within(screen.getAllByRole('list')[0]).getAllByRole('listitem')).toHaveLength(2),
    );
    expect(screen.getByRole('button', { name: 'Contract' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.type(screen.getByRole('searchbox'), 'driver');
    await waitFor(() => {
      const list = screen.getAllByRole('list')[0];
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
      expect(within(list).getByText('Driver')).toBeInTheDocument();
    });

    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() =>
      expect(within(screen.getAllByRole('list')[0]).getAllByRole('listitem')).toHaveLength(4),
    );
  });

  it('pages through an employer with more roles than fit on one page', async () => {
    const base = page().openings[0];
    fetchCareersPage.mockImplementation((_slug: string, query: JobQuery) =>
      Promise.resolve(
        page({
          openings: [{ ...base, slug: `p${query.page}`, jobTitle: `Role on page ${query.page}` }],
          totalCount: 34,
          totalOpenCount: 34,
          page: query.page,
          pageSize: 20,
          totalPages: 2,
        }),
      ),
    );

    render(<CareersContent />);

    expect(await screen.findByText('Role on page 1')).toBeInTheDocument();
    expect(screen.getByText('1–20')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('Role on page 2')).toBeInTheDocument();
    expect(screen.getByText('21–34')).toBeInTheDocument();
    expect(fetchCareersPage).toHaveBeenLastCalledWith('acme-apparels', expect.objectContaining({ page: 2 }));
    // The page number is in the link, so the candidate can send on the page they are looking at.
    expect(replace).toHaveBeenLastCalledWith('/careers/?c=acme-apparels&page=2', { scroll: false });
  });

  it('asks for the search, the chip, the order and the page the link carries', async () => {
    searchParams.current = new URLSearchParams('c=acme-apparels&q=driver&type=Contract&soon=1&sort=title&page=2');
    fetchCareersPage.mockResolvedValue(page({ totalCount: 34, page: 2, pageSize: 20, totalPages: 2 }));

    render(<CareersContent />);

    await waitFor(() => expect(fetchCareersPage).toHaveBeenCalled());
    expect(fetchCareersPage).toHaveBeenCalledWith(
      'acme-apparels',
      expect.objectContaining({
        query: 'driver',
        employmentType: 'Contract',
        closingSoon: true,
        sort: 'title',
        page: 2,
      }),
    );
  });

  it('keeps the employer in the link and drops a filter that was cleared', async () => {
    searchParams.current = new URLSearchParams('c=acme-apparels&type=Contract&page=3');
    const base = page().openings[0];
    fetchCareersPage.mockResolvedValue(
      page({
        openings: [base, { ...base, slug: 'b', jobTitle: 'Driver', employmentType: 'Contract' }],
        facets: facetsFor([base, { ...base, slug: 'b', employmentType: 'Contract' }]),
      }),
    );

    render(<CareersContent />);

    await userEvent.click(await screen.findByRole('button', { name: 'All' }));

    // Page three of this employer's contract roles is not page three of all of them, so the page
    // number goes with the filter — but the employer the page is about never does.
    expect(replace).toHaveBeenLastCalledWith('/careers/?c=acme-apparels', { scroll: false });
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
