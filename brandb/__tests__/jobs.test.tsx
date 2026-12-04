import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import JobsContent from '@/app/jobs/JobsContent';
import { pageNumbers } from '@/components/jobs/Pager';
import { DEFAULT_PAGE_SIZE, EMPTY_FACETS, JobListing, JobsPage, postedLabel } from '@/lib/careers';

const searchParams = { current: new URLSearchParams() };
const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useSearchParams: () => searchParams.current,
  useRouter: () => ({ replace }),
  usePathname: () => '/jobs/',
}));

const fetchJobs = vi.fn();

vi.mock('@/lib/careers', async () => {
  const actual = await vi.importActual<typeof import('@/lib/careers')>('@/lib/careers');
  return { ...actual, fetchJobs: (...args: unknown[]) => fetchJobs(...args) };
});

const job = (over: Partial<JobListing> = {}): JobListing => ({
  slug: 'abc123',
  jobTitle: 'Senior Accountant',
  employmentType: 'Permanent',
  experienceLevel: '5_10',
  summary: 'Own the month-end close.',
  closesAt: null,
  publishedAt: null,
  businessName: 'Acme Apparels',
  businessLogoUrl: null,
  careersSlug: 'acme',
  ...over,
});

const jobs = [
  job(),
  job({ slug: 'd1', jobTitle: 'Machine Operator', experienceLevel: 'FRESHER' }),
  job({ slug: 'z1', jobTitle: 'Driver', businessName: 'Zen Logistics', careersSlug: 'zen', experienceLevel: '1_3' }),
];

/**
 * One page of the board as the server answers it. The board draws its totals and its filter
 * options from these numbers rather than from the roles, because the roles are only ever one page.
 */
const boardPage = (over: Partial<JobsPage> = {}): JobsPage => {
  const listed = over.jobs ?? jobs;
  const total = over.totalCount ?? listed.length;

  return {
    jobs: listed,
    totalCount: total,
    totalOpenCount: total,
    businessCount: new Set(listed.map((j) => j.careersSlug)).size,
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(total / DEFAULT_PAGE_SIZE)),
    facets: {
      ...EMPTY_FACETS,
      employmentTypes: { allCount: total, options: [{ value: 'Permanent', label: 'Permanent', count: total }] },
      experienceLevels: {
        allCount: total,
        options: [
          { value: 'FRESHER', label: 'FRESHER', count: 1 },
          { value: '5_10', label: '5_10', count: 1 },
        ],
      },
      businesses: {
        allCount: total,
        options: [
          { value: 'acme', label: 'Acme Apparels', count: 2 },
          { value: 'zen', label: 'Zen Logistics', count: 1 },
        ],
      },
      unfilteredCount: total,
    },
    ...over,
  };
};

describe('JobsContent', () => {
  beforeEach(() => {
    searchParams.current = new URLSearchParams();
    replace.mockReset();
    fetchJobs.mockReset();
  });

  it('shows every role the server sent as its own card, with a tagged apply link', async () => {
    fetchJobs.mockResolvedValue(boardPage());

    const { container } = render(<JobsContent />);

    expect(await screen.findByRole('heading', { name: 'Senior Accountant' })).toBeInTheDocument();
    expect(container.querySelectorAll('.jb-grid > .jb-card')).toHaveLength(3);
    expect([...container.querySelectorAll('.jb-card-biz-name')].map((el) => el.textContent)).toEqual([
      'Acme Apparels',
      'Acme Apparels',
      'Zen Logistics',
    ]);
    const links = screen.getAllByRole('link', { name: /view & apply/i });
    expect(links[0]).toHaveAttribute('href', expect.stringContaining('&src=portal'));
  });

  it('keeps the order the server sent rather than re-sorting the page', async () => {
    const ordered = [job({ slug: 'a', jobTitle: 'Zookeeper' }), job({ slug: 'b', jobTitle: 'Accountant' })];
    fetchJobs.mockResolvedValue(boardPage({ jobs: ordered }));

    const { container } = render(<JobsContent />);

    await screen.findByRole('heading', { name: 'Zookeeper' });
    expect([...container.querySelectorAll('.jb-card-title h3')].map((el) => el.textContent)).toEqual([
      'Zookeeper',
      'Accountant',
    ]);
  });

  it('asks the server for the filters, sort and page in the URL', async () => {
    searchParams.current = new URLSearchParams('q=driver&exp=FRESHER&type=Permanent&b=zen&soon=1&sort=title&page=3');
    fetchJobs.mockResolvedValue(boardPage());

    render(<JobsContent />);

    await waitFor(() => expect(fetchJobs).toHaveBeenCalled());
    expect(fetchJobs).toHaveBeenCalledWith({
      query: 'driver',
      experience: 'FRESHER',
      employmentType: 'Permanent',
      business: 'zen',
      closingSoon: true,
      sort: 'title',
      page: 3,
    });
  });

  it('draws the filter counts the server sent, not counts of the page on screen', async () => {
    fetchJobs.mockResolvedValue(
      boardPage({
        jobs: [job()],
        totalCount: 40,
        facets: {
          ...EMPTY_FACETS,
          employmentTypes: { allCount: 40, options: [{ value: 'Permanent', label: 'Permanent', count: 31 }] },
          unfilteredCount: 40,
        },
      }),
    );

    render(<JobsContent />);

    const permanent = await screen.findByText('Permanent', { selector: '.jb-opt span' });
    expect(permanent.parentElement).toHaveTextContent('31');
    expect(screen.getByText(/of 40 roles/)).toBeInTheDocument();
  });

  it('shows the error when the board cannot load, and retries', async () => {
    fetchJobs.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(boardPage());

    render(<JobsContent />);

    expect(await screen.findByText('We couldn’t load the jobs')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('heading', { name: 'Senior Accountant' })).toBeInTheDocument();
    expect(fetchJobs).toHaveBeenCalledTimes(2);
  });

  it('shows active filters as chips that remove themselves', async () => {
    searchParams.current = new URLSearchParams('exp=FRESHER&b=acme');
    fetchJobs.mockResolvedValue(boardPage());

    render(<JobsContent />);

    await userEvent.click(await screen.findByRole('button', { name: 'Remove filter: No experience needed' }));
    expect(replace).toHaveBeenCalledWith('/jobs/?b=acme', { scroll: false });
  });

  it('sorts from inside the filter panel', async () => {
    fetchJobs.mockResolvedValue(boardPage());

    render(<JobsContent />);

    // Sorting is one of the filter controls now, not a separate thing floating over the grid.
    const panel = within(await screen.findByRole('complementary', { name: 'Filters & sort' }));
    await userEvent.selectOptions(panel.getByRole('combobox'), 'title');

    expect(replace).toHaveBeenCalledWith('/jobs/?sort=title', { scroll: false });
  });

  it('keeps the chips out of the results column until something is filtered', async () => {
    fetchJobs.mockResolvedValue(boardPage());

    const { container } = render(<JobsContent />);

    await screen.findByRole('heading', { name: 'Senior Accountant' });
    // An empty chip row would space the grid away from the top of the column for no reason.
    expect(container.querySelector('.jb-chips')).toBeNull();
  });

  it('says a search matched nothing without claiming the board is empty', async () => {
    searchParams.current = new URLSearchParams('q=astronaut');
    fetchJobs.mockResolvedValue(boardPage({ jobs: [], totalCount: 0, totalOpenCount: 12 }));

    render(<JobsContent />);

    expect(await screen.findByText('No roles match these filters')).toBeInTheDocument();
  });

  it('says the board is empty only when nothing is open anywhere', async () => {
    fetchJobs.mockResolvedValue(boardPage({ jobs: [], totalCount: 0, totalOpenCount: 0 }));

    render(<JobsContent />);

    expect(await screen.findByText('No open roles right now')).toBeInTheDocument();
  });

  describe('paging', () => {
    it('shows no pager while everything fits on one page', async () => {
      fetchJobs.mockResolvedValue(boardPage());

      render(<JobsContent />);

      await screen.findByRole('heading', { name: 'Senior Accountant' });
      expect(screen.queryByRole('navigation', { name: /pages/i })).not.toBeInTheDocument();
    });

    it('says which roles are on screen and puts the next page in the URL', async () => {
      fetchJobs.mockResolvedValue(boardPage({ totalCount: 34, page: 1, pageSize: 20, totalPages: 2 }));

      render(<JobsContent />);

      expect(await screen.findByText('1–20')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(replace).toHaveBeenCalledWith('/jobs/?page=2', { scroll: false });
    });

    it('counts the last page from where it actually ends', async () => {
      searchParams.current = new URLSearchParams('page=2');
      fetchJobs.mockResolvedValue(boardPage({ totalCount: 34, page: 2, pageSize: 20, totalPages: 2 }));

      render(<JobsContent />);

      expect(await screen.findByText('21–34')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    });

    it('drops back to page one when a filter changes', async () => {
      searchParams.current = new URLSearchParams('page=3');
      fetchJobs.mockResolvedValue(boardPage({ totalCount: 60, page: 3, pageSize: 20, totalPages: 3 }));

      render(<JobsContent />);

      await screen.findByText('41–60');
      await userEvent.click(screen.getByRole('radio', { name: /Zen Logistics/ }));

      // Page three of every role is not page three of this employer's roles.
      expect(replace).toHaveBeenCalledWith('/jobs/?b=zen', { scroll: false });
    });
  });
});

describe('pageNumbers', () => {
  it('lists every page while there are few', () => {
    expect(pageNumbers(1, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('keeps the first, the last and the pages either side, marking the gaps', () => {
    expect(pageNumbers(6, 12)).toEqual([1, -1, 5, 6, 7, -1, 12]);
  });

  it('does not mark a gap of nothing', () => {
    expect(pageNumbers(2, 10)).toEqual([1, 2, 3, -1, 10]);
  });
});

describe('job dates', () => {
  it('describes when a role was posted', () => {
    expect(postedLabel(new Date().toISOString())).toBe('Posted today');
    expect(postedLabel(new Date(Date.now() - 3 * 86_400_000).toISOString())).toBe('Posted 3 days ago');
    expect(postedLabel(null)).toBeNull();
  });
});
