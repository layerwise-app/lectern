import { createFileRoute } from '@tanstack/react-router';
import { Bench } from '~/components/bench/Bench';
import { site, siteUrl } from '~/lib/site';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/')({
  validateSearch: (s: Record<string, unknown>): { d?: string } => (typeof s.d === 'string' && /^[\w-]{1,64}$/.test(s.d) ? { d: s.d } : {}),
  head: () =>
    seo({
      title: 'Lectern: write the outline, the slides set themselves',
      description: site.description,
      path: '/',
      jsonLd: { '@context': 'https://schema.org', '@type': 'WebApplication', name: site.name, url: siteUrl('/'), applicationCategory: 'BusinessApplication', operatingSystem: 'Any', description: site.description }
    }),
  component: Home
});

function Home() {
  const { d } = Route.useSearch();
  return <Bench wanted={d} />;
}
