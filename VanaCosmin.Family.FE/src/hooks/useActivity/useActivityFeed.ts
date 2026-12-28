import { useEffect, useRef, useState } from 'react';

import type { ActivityEntryResponse, ActivityPageResponse } from '~/store';

import { appendPage } from './common';

type Status = 'loading' | 'ready' | 'loadingMore' | 'failed';

type Feed = {
  key: string;
  attempt: number;
  entries: ActivityEntryResponse[];
  nextBefore: string | null;
  status: Status;
};

export function useActivityFeed(
  key: string,
  load: (before?: string) => Promise<ActivityPageResponse>,
) {
  const [attempt, setAttempt] = useState(0);
  const [feed, setFeed] = useState<Feed>({
    key: '',
    attempt: -1,
    entries: [],
    nextBefore: null,
    status: 'loading',
  });
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let cancelled = false;
    loadRef.current().then(
      (page) => {
        if (!cancelled)
          setFeed({
            key,
            attempt,
            entries: page.entries,
            nextBefore: page.nextBefore,
            status: 'ready',
          });
      },
      () => {
        if (!cancelled) setFeed({ key, attempt, entries: [], nextBefore: null, status: 'failed' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, attempt]);

  const current: Feed =
    feed.key === key && feed.attempt === attempt
      ? feed
      : { key, attempt, entries: [], nextBefore: null, status: 'loading' };

  const loadMore = async () => {
    if (!current.nextBefore || current.status !== 'ready') return;
    const before = current.nextBefore;
    const same = (other: Feed) => other.key === key && other.attempt === attempt;
    setFeed((state) => (same(state) ? { ...state, status: 'loadingMore' } : state));
    try {
      const page = await loadRef.current(before);
      setFeed((state) =>
        same(state)
          ? {
              ...state,
              entries: appendPage(state.entries, page.entries),
              nextBefore: page.nextBefore,
              status: 'ready',
            }
          : state,
      );
    } catch {
      setFeed((state) => (same(state) ? { ...state, status: 'failed' } : state));
    }
  };

  return {
    entries: current.entries,
    hasMore: !!current.nextBefore,
    status: current.status,
    loadMore,
    retry: () => setAttempt((value) => value + 1),
  };
}
