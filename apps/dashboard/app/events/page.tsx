import { EventFeed } from '@/components/EventFeed';
import { PageHeader } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Live events' };

export default function Events() {
  return (
    <>
      <PageHeader
        title="Live events"
        subtitle="Platform events as they happen: consent changes, storage writes, function and workflow status."
      />
      <EventFeed />
    </>
  );
}
