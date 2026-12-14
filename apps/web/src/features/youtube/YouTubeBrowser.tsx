import { extractYouTubeVideoId, type QueueState } from '@relay/shared';
import {
  ChevronLeft,
  ListVideo,
  Play,
  Plus,
  Search,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { appConfig } from '../../config/app.config';
import { copy } from '../../copy/en';
import { AvatarBadge } from '../profile/avatars';

export type YouTubeResult = {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl: string;
  durationSeconds?: number;
  viewCount?: string;
};

function formatDuration(seconds: number | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds)) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0)
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

type YouTubeBrowserProps = {
  queue: QueueState;
  initialTab?: 'browse' | 'queue';
  onAddToQueue: (item: YouTubeResult, playNow: boolean) => void;
  onPlayQueueItem: (itemId: string) => void;
  onRemoveQueueItem: (itemId: string) => void;
  onSkipNext: () => void;
  onClearQueue: () => void;
  onClose?: () => void;
};

export function YouTubeBrowser({
  queue,
  initialTab = 'browse',
  onAddToQueue,
  onPlayQueueItem,
  onRemoveQueueItem,
  onSkipNext,
  onClearQueue,
  onClose,
}: YouTubeBrowserProps) {
  const [tab, setTab] = useState<'browse' | 'queue'>(initialTab);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<YouTubeResult[]>([]);
  const [apiConfigured, setApiConfigured] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadFeed = useCallback(async (nextCategory: string) => {
    setLoading(true);
    setError('');
    try {
      const url = new URL('/api/youtube/feed', appConfig.signalUrl);
      url.searchParams.set('category', nextCategory);
      const res = await fetch(url.toString());
      if (!res.ok) throw new Error('feed_failed');
      const data = (await res.json()) as {
        configured: boolean;
        items: YouTubeResult[];
      };
      setApiConfigured(data.configured);
      setItems(data.items ?? []);
    } catch {
      setError('Could not load YouTube feed right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'browse' && !query.trim()) {
      void loadFeed(category);
    }
  }, [category, loadFeed, query, tab]);

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      void loadFeed(category);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const directId = extractYouTubeVideoId(trimmed);
      if (directId) {
        const url = new URL('/api/youtube/resolve', appConfig.signalUrl);
        url.searchParams.set('url', directId);
        const res = await fetch(url.toString());
        if (res.ok) {
          const data = (await res.json()) as { item?: YouTubeResult };
          if (data.item) {
            setItems([data.item]);
            return;
          }
        }
        setItems([
          {
            videoId: directId,
            title: `YouTube video (${directId})`,
            channel: 'YouTube',
            thumbnailUrl: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
          },
        ]);
        return;
      }

      const url = new URL('/api/youtube/search', appConfig.signalUrl);
      url.searchParams.set('q', trimmed);
      const res = await fetch(url.toString());
      if (!res.ok) throw new Error('search_failed');
      const data = (await res.json()) as {
        configured: boolean;
        items: YouTubeResult[];
      };
      setApiConfigured(data.configured);
      setItems(data.items ?? []);
    } catch {
      setError('Could not search YouTube right now.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      className="flex h-full min-h-0 flex-col bg-[#0f0f10]/95 text-white backdrop-blur-xl"
      data-ui="youtube-browser"
      aria-label={copy.room.browseTitle}
    >
      {/* Top header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              aria-label={copy.room.close}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          )}
          <span className="inline-flex items-center gap-2 text-sm font-semibold">
            <span
              className="inline-flex h-5 w-7 items-center justify-center rounded-md bg-red-600 text-white"
              aria-hidden="true"
            >
              <Play size={11} fill="currentColor" />
            </span>
            {copy.room.browseTitle}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-full bg-white/10 p-0.5">
          <button
            type="button"
            onClick={() => setTab('browse')}
            className={`min-h-8 rounded-full px-3 text-xs font-semibold transition ${
              tab === 'browse'
                ? 'bg-white text-black'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            {copy.room.browseTab}
          </button>
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`min-h-8 rounded-full px-3 text-xs font-semibold transition ${
              tab === 'queue'
                ? 'bg-white text-black'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            {copy.room.queueTab} ({queue.items.length})
          </button>
        </div>
      </div>

      {tab === 'browse' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Search / paste URL */}
          <form
            onSubmit={handleSearch}
            className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5"
          >
            <div className="relative flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={copy.room.searchPlaceholder}
                aria-label={copy.room.searchPlaceholder}
                className="h-10 w-full rounded-full border border-white/15 bg-white/5 pr-3 pl-9 text-sm text-white placeholder:text-zinc-400 focus:border-white/40 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="h-10 shrink-0 rounded-full bg-white px-4 text-xs font-semibold text-black hover:bg-zinc-200"
            >
              {copy.room.searchButton}
            </button>
          </form>

          {/* Category filter pills */}
          <div className="flex gap-2 overflow-x-auto border-b border-white/10 px-3 py-2 no-scrollbar">
            {copy.room.categories.map((cat) => {
              const active = category === cat.id && !query.trim();
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setCategory(cat.id);
                  }}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Results */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
            {!apiConfigured && items.length === 0 && !loading && (
              <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 text-xs leading-relaxed text-zinc-300">
                {copy.room.apiKeyNotice}
              </div>
            )}
            {error && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                {error}
              </p>
            )}
            {loading && (
              <p className="py-6 text-center text-xs text-zinc-400">
                Loading videos…
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {items.map((item) => {
                const dur = formatDuration(item.durationSeconds);
                return (
                  <article
                    key={item.videoId}
                    className="overflow-hidden rounded-xl border border-white/10 bg-white/5 transition hover:border-white/25"
                  >
                    <div className="relative aspect-video bg-black">
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      {dur && (
                        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                          {dur}
                        </span>
                      )}
                    </div>
                    <div className="space-y-2 p-2.5">
                      <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                        {item.title}
                      </h3>
                      <p className="truncate text-[11px] text-zinc-400">
                        {item.channel}
                        {item.viewCount ? ` · ${item.viewCount}` : ''}
                      </p>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onAddToQueue(item, true)}
                          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-white px-2.5 text-xs font-semibold text-black hover:bg-zinc-200"
                        >
                          <Play size={13} aria-hidden="true" />
                          {copy.room.playNow}
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToQueue(item, false)}
                          className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
                        >
                          <Plus size={13} aria-hidden="true" />
                          {copy.room.queueTab}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {queue.items.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
              <button
                type="button"
                onClick={onSkipNext}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/20"
              >
                <SkipForward size={14} aria-hidden="true" />
                {copy.room.skipNext}
              </button>
              <button
                type="button"
                onClick={onClearQueue}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <Trash2 size={14} aria-hidden="true" />
                {copy.room.clearQueue}
              </button>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-2">
            {queue.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-zinc-400">
                <ListVideo size={28} aria-hidden="true" />
                <p className="max-w-xs text-xs">{copy.room.queueEmpty}</p>
              </div>
            ) : (
              queue.items.map((item, idx) => {
                const active = idx === queue.currentIndex;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-2.5 rounded-xl border p-2 transition ${
                      active
                        ? 'border-white/40 bg-white/15'
                        : 'border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayQueueItem(item.id)}
                      className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-black"
                      aria-label={`Play ${item.title}`}
                    >
                      {item.thumbnailUrl && (
                        <img
                          src={item.thumbnailUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      )}
                      {active && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-[10px] font-bold uppercase tracking-wider text-white">
                          Playing
                        </span>
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-xs font-semibold text-white">
                        {item.title}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-400">
                        <AvatarBadge
                          avatarId={item.addedByAvatarId}
                          name={item.addedByName}
                          size={16}
                        />
                        <span className="truncate">{item.addedByName}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveQueueItem(item.id)}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
                      aria-label={copy.room.removeItem}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
}
