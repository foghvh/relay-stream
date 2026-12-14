import {
  extractYouTubeVideoId,
  sanitizeYouTubeThumbnailUrl,
} from '@relay/shared';

export type YouTubeBrowserItem = {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl: string;
  durationSeconds?: number;
  viewCount?: string;
  publishedAt?: string;
};

const CATEGORY_MAP: Record<string, string | undefined> = {
  all: undefined,
  music: '10',
  gaming: '20',
  sports: '17',
  comedy: '23',
  news: '25',
};

const CACHE_TTL_MS = 10 * 60 * 1_000;
const responseCache = new Map<
  string,
  { expiresAt: number; items: YouTubeBrowserItem[] }
>();

function readCache(key: string): YouTubeBrowserItem[] | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.items;
}

function writeCache(key: string, items: YouTubeBrowserItem[]): void {
  if (responseCache.size > 60) {
    const firstKey = responseCache.keys().next().value;
    if (firstKey) responseCache.delete(firstKey);
  }
  responseCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, items });
}

export function parseIsoDuration(iso: string | undefined): number | undefined {
  if (!iso) return undefined;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return undefined;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return hours * 3600 + minutes * 60 + seconds;
}

function formatCompactViews(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return undefined;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M views`;
  if (num >= 1_000) return `${Math.round(num / 1_000)}K views`;
  return `${num} views`;
}

function defaultThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

type YtVideosResponse = {
  items?: Array<{
    id?: string;
    snippet?: {
      title?: string;
      channelTitle?: string;
      publishedAt?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
      };
    };
    contentDetails?: { duration?: string };
    statistics?: { viewCount?: string };
  }>;
};

type YtSearchResponse = {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      publishedAt?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
      };
    };
  }>;
};

export async function resolveYouTubeVideo(
  input: string,
  apiKey?: string,
  fetcher: typeof fetch = fetch,
): Promise<YouTubeBrowserItem | null> {
  const videoId = extractYouTubeVideoId(input);
  if (!videoId) return null;

  if (apiKey) {
    try {
      const url = new URL('https://www.googleapis.com/youtube/v3/videos');
      url.searchParams.set('part', 'snippet,contentDetails,statistics');
      url.searchParams.set('id', videoId);
      url.searchParams.set('key', apiKey);
      const res = await fetcher(url.toString());
      if (res.ok) {
        const data = (await res.json()) as YtVideosResponse;
        const item = data.items?.[0];
        if (item?.snippet?.title) {
          return {
            videoId,
            title: item.snippet.title.slice(0, 160),
            channel: (item.snippet.channelTitle ?? 'YouTube').slice(0, 80),
            thumbnailUrl:
              sanitizeYouTubeThumbnailUrl(
                item.snippet.thumbnails?.high?.url ??
                  item.snippet.thumbnails?.medium?.url,
              ) ?? defaultThumbnail(videoId),
            durationSeconds: parseIsoDuration(item.contentDetails?.duration),
            viewCount: formatCompactViews(item.statistics?.viewCount),
            publishedAt: item.snippet.publishedAt,
          };
        }
      }
    } catch {
      /* fall through to oEmbed */
    }
  }

  try {
    const oembedUrl = new URL('https://www.youtube.com/oembed');
    oembedUrl.searchParams.set(
      'url',
      `https://www.youtube.com/watch?v=${videoId}`,
    );
    oembedUrl.searchParams.set('format', 'json');
    const res = await fetcher(oembedUrl.toString());
    if (res.ok) {
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (data.title) {
        return {
          videoId,
          title: data.title.slice(0, 160),
          channel: (data.author_name ?? 'YouTube').slice(0, 80),
          thumbnailUrl:
            sanitizeYouTubeThumbnailUrl(data.thumbnail_url) ??
            defaultThumbnail(videoId),
        };
      }
    }
  } catch {
    /* return fallback metadata below */
  }

  return {
    videoId,
    title: `YouTube video (${videoId})`,
    channel: 'YouTube',
    thumbnailUrl: defaultThumbnail(videoId),
  };
}

export async function fetchYouTubeFeed(
  category: string,
  apiKey?: string,
  fetcher: typeof fetch = fetch,
): Promise<{ configured: boolean; items: YouTubeBrowserItem[] }> {
  if (!apiKey) return { configured: false, items: [] };
  const normalizedCategory = category in CATEGORY_MAP ? category : 'all';
  const cacheKey = `feed:${normalizedCategory}`;
  const cached = readCache(cacheKey);
  if (cached) return { configured: true, items: cached };

  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'snippet,contentDetails,statistics');
  url.searchParams.set('chart', 'mostPopular');
  url.searchParams.set('maxResults', '16');
  url.searchParams.set('regionCode', 'US');
  const categoryId = CATEGORY_MAP[normalizedCategory];
  if (categoryId) url.searchParams.set('videoCategoryId', categoryId);
  url.searchParams.set('key', apiKey);

  const res = await fetcher(url.toString());
  if (!res.ok) {
    return { configured: true, items: [] };
  }
  const data = (await res.json()) as YtVideosResponse;
  const items: YouTubeBrowserItem[] = (data.items ?? []).flatMap((entry) => {
    const videoId = entry.id;
    const title = entry.snippet?.title;
    if (!videoId || !title) return [];
    return [
      {
        videoId,
        title: title.slice(0, 160),
        channel: (entry.snippet?.channelTitle ?? 'YouTube').slice(0, 80),
        thumbnailUrl:
          sanitizeYouTubeThumbnailUrl(
            entry.snippet?.thumbnails?.high?.url ??
              entry.snippet?.thumbnails?.medium?.url,
          ) ?? defaultThumbnail(videoId),
        durationSeconds: parseIsoDuration(entry.contentDetails?.duration),
        viewCount: formatCompactViews(entry.statistics?.viewCount),
        publishedAt: entry.snippet?.publishedAt,
      },
    ];
  });
  writeCache(cacheKey, items);
  return { configured: true, items };
}

export async function searchYouTubeVideos(
  query: string,
  apiKey?: string,
  fetcher: typeof fetch = fetch,
): Promise<{ configured: boolean; items: YouTubeBrowserItem[] }> {
  const trimmed = query.trim().slice(0, 120);
  if (!trimmed) return { configured: Boolean(apiKey), items: [] };

  const directId = extractYouTubeVideoId(trimmed);
  if (directId) {
    const resolved = await resolveYouTubeVideo(directId, apiKey, fetcher);
    return {
      configured: Boolean(apiKey),
      items: resolved ? [resolved] : [],
    };
  }

  if (!apiKey) return { configured: false, items: [] };

  const cacheKey = `search:${trimmed.toLowerCase()}`;
  const cached = readCache(cacheKey);
  if (cached) return { configured: true, items: cached };

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoEmbeddable', 'true');
  url.searchParams.set('maxResults', '12');
  url.searchParams.set('q', trimmed);
  url.searchParams.set('key', apiKey);

  const res = await fetcher(url.toString());
  if (!res.ok) return { configured: true, items: [] };
  const data = (await res.json()) as YtSearchResponse;
  const items: YouTubeBrowserItem[] = (data.items ?? []).flatMap((entry) => {
    const videoId = entry.id?.videoId;
    const title = entry.snippet?.title;
    if (!videoId || !title) return [];
    return [
      {
        videoId,
        title: title.slice(0, 160),
        channel: (entry.snippet?.channelTitle ?? 'YouTube').slice(0, 80),
        thumbnailUrl:
          sanitizeYouTubeThumbnailUrl(
            entry.snippet?.thumbnails?.high?.url ??
              entry.snippet?.thumbnails?.medium?.url,
          ) ?? defaultThumbnail(videoId),
        publishedAt: entry.snippet?.publishedAt,
      },
    ];
  });
  writeCache(cacheKey, items);
  return { configured: true, items };
}
