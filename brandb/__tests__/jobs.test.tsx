import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import JobsContent from '@/app/jobs/JobsContent';
import {
  JobListing,
  filterJobs,
  groupByBusiness,
  postedLabel,
  sortJobs,
  EMPTY_FILTERS,
} from '@/lib/careers';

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
  job({
    slug: 'z1',
    jobTitle: 'Driver',
    businessName: 'Zen Logistics',
    careersSlug: 'zen',
    experienceLevel: '1_3',
  }),
];

describe('job helpers', () => {
  it('filters by experience and search text', () => {
    expect(filterJobs(jobs, { ...EMPTY_FILTERS, experience: 'FRESHER' })).toHaveLength(1);
    expect(filterJobs(jobs, { ...EMPTY_FILTERS, query: 'zen' })).toHaveLength(1);
    expect(filterJobs(jobs, EMPTY_FILTERS)).toHaveLength(3);
  });

  it('groups by business, sorted by name', () => {
    const groups = groupByBusiness(jobs);
    expect(groups.map((g) => g.businessName)).toEqual(['Acme Apparels', 'Zen Logistics']);
    expect(groups[0].jobs).toHaveLength(2);
  });
});

describe('JobsContent', () => {
  beforeEach(() => {
    searchParams.current = new URLSearchParams();
    fetchJobs.mockReset();
  });

  it('shows roles grouped under each business with a tagged apply link', async () => {
    fetchJobs.mockResolvedValue(jobs);

    render(<JobsContent />);

    expect(await screen.findByRole('heading', { name: 'Acme Apparels' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Zen Logistics' })).toBeInTheDocument();
    expect(screen.getByText('3 open roles')).toBeInTheDocument();

    const links = screen.getAllByRole('link', { name: /view & apply/i });
    expect(links[0]).toHaveAttribute('href', expect.stringContaining('&src=portal'));
  });

  it('applies filters from the URL', async () => {
    searchParams.current = new URLSearchParams('exp=FRESHER');
    fetchJobs.mockResolvedValue(jobs);

    render(<JobsContent />);

    expect(await screen.findByText('Machine Operator')).toBeInTheDocument();
    expect(screen.queryByText('Driver')).not.toBeInTheDocument();
  });

  it('shows the error when the board cannot load, and retries', async () => {
    fetchJobs.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(jobs);

    render(<JobsContent />);

    expect(await screen.findByText('We couldn’t load the jobs')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('3 open roles')).toBeInTheDocument();
    expect(fetchJobs).toHaveBeenCalledTimes(2);
  });

  it('shows active filters as chips that remove themselves', async () => {
    replace.mockReset();
    searchParams.current = new URLSearchParams('exp=FRESHER&b=acme');
    fetchJobs.mockResolvedValue(jobs);

    render(<JobsContent />);

    await userEvent.click(await screen.findByRole('button', { name: 'Remove filter: No experience needed' }));
    expect(replace).toHaveBeenCalledWith('/jobs/?b=acme', { scroll: false });
  });

  it('keeps only roles closing soon when asked', async () => {
    const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
    searchParams.current = new URLSearchParams('soon=1');
    fetchJobs.mockResolvedValue([...jobs, job({ slug: 's1', jobTitle: 'Night Guard', closesAt: soon })]);

    render(<JobsContent />);

    expect(await screen.findByText('Night Guard')).toBeInTheDocument();
    expect(screen.getByText('1 open role', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('Closing soon', { selector: '.jb-badge' })).toBeInTheDocument();
  });

  it('falls back to initials when a business has no logo', async () => {
    fetchJobs.mockResolvedValue(jobs);

    const { container } = render(<JobsContent />);

    await screen.findByRole('heading', { name: 'Acme Apparels' });
    expect(container.querySelector('.jb-logo')).toHaveTextContent('AA');
  });
});

describe('job sorting and dates', () => {
  it('sorts newest first with undated roles last', () => {
    const sorted = sortJobs(
      [
        job({ slug: 'a', jobTitle: 'Old', publishedAt: '2026-01-01T00:00:00Z' }),
        job({ slug: 'b', jobTitle: 'Undated', publishedAt: null }),
        job({ slug: 'c', jobTitle: 'Fresh', publishedAt: '2026-06-01T00:00:00Z' }),
      ],
      'newest',
    );
    expect(sorted.map((j) => j.jobTitle)).toEqual(['Fresh', 'Old', 'Undated']);
  });

  it('describes when a role was posted', () => {
    expect(postedLabel(new Date().toISOString())).toBe('Posted today');
    expect(postedLabel(new Date(Date.now() - 3 * 86_400_000).toISOString())).toBe('Posted 3 days ago');
    expect(postedLabel(null)).toBeNull();
  });
});
