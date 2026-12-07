const RSS2JSON    = 'https://api.rss2json.com/v1/api.json?rss_url=';
const ALLORIGINS  = 'https://api.allorigins.win/get?url=';
const CORSPROXY   = 'https://corsproxy.io/?';
const ARTICLE_API = '/api/article?url=';
const TTS_API     = '/api/tts';
const YOUTUBE_API = '/api/youtube?input=';
const FEED_API    = '/api/feed?input=';
const CACHE_TTL   = 5 * 60 * 1000; // 5 minutes
const ARTICLE_CACHE_TTL = 10 * 60 * 1000;
const ARTICLE_NEGATIVE_CACHE_DEFAULT_TTL = 20 * 1000;
const ARTICLE_NEGATIVE_CACHE_MIN_TTL = 5 * 1000;
const ARTICLE_NEGATIVE_CACHE_MAX_TTL = 5 * 60 * 1000;
const ARTICLE_CACHE_MAX_ENTRIES = 120;
const ARTICLE_NEGATIVE_CACHE_MAX_ENTRIES = 120;
const ARTICLE_REQUEST_MAX_IN_FLIGHT = 32;
const TTS_CACHE_NAME = 'flux-tts-george-v1';
const TTS_CHUNK_MAX = 420;
const TTS_PLAYBACK_RATE = 1.1;
const FEED_ARTICLE_LIMIT = 20;
const PULL_REFRESH_THRESHOLD = 72;
const ARTICLE_SWIPE_BACK_THRESHOLD = 78;
const ARTICLE_HOSTS = new Set(['telex.hu','www.telex.hu','index.hu','www.index.hu','hvg.hu','www.hvg.hu','portfolio.hu','www.portfolio.hu','444.hu','www.444.hu','24.hu','www.24.hu']);
try { history.scrollRestoration = 'manual'; } catch(e) {}
let activeArticleMode = null;
let pendingArticleSwipeClose = false;
let pendingArticleScrollTop = 0;
let lastClosedArticle = null;
const articleScrollPositions = new Map();
let currentArticleIds = [];
let articleSpeech = freshArticleSpeech();
function fetchT(url, opts = {}, ms = 8000) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(tid));
}
async function firstResult(attempts, accept = Boolean) {
  for (const attempt of attempts) {
    try {
      const value = await attempt();
      if (accept(value)) return value;
    } catch(e) {}
  }
  return null;
}
function proxyTextAttempts(url, ms = 10000) {
  return [
    () => fetchT(CORSPROXY + encodeURIComponent(url), { cache: 'no-store' }, ms).then(r => r.ok ? r.text() : Promise.reject()),
    () => fetchT(ALLORIGINS + encodeURIComponent(url), { cache: 'no-store' }, ms).then(r => r.ok ? r.json().then(d => d.contents) : Promise.reject()),
    () => fetchT('https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(url), { cache: 'no-store' }, ms).then(r => r.ok ? r.text() : Promise.reject())
  ];
}
function cacheBustUrl(url, bust = false) {
  return bust ? url + (url.includes('?') ? '&' : '?') + '_=' + Date.now() : url;
}
const PRESETS = {
  default: { name: 'Alap',
    light: { bg:'#ffffff', bg2:'#f5f5f5', card:'#ffffff', hover:'#f0f0f0', text:'#111111', text2:'#555555', muted:'#999999', border:'#e8e8e8', ac:'#0891b2', ac2:'#0e7490', acl:'#cffafe' },
    dark:  { bg:'#111111', bg2:'#1c1c1c', card:'#1c1c1c', hover:'#252525', text:'#eeeeee', text2:'#aaaaaa', muted:'#666666', border:'#2c2c2c', ac:'#22d3ee', ac2:'#0891b2', acl:'#164e63' }
  },
  nord: { name: 'Fjord',
    light: { bg:'#eceff4', bg2:'#e5e9f0', card:'#ffffff', hover:'#dce5f0', text:'#2e3440', text2:'#4c566a', muted:'#9aa3b0', border:'#d8dee9', ac:'#5e81ac', ac2:'#4c6f94', acl:'#dce5f0' },
    dark:  { bg:'#2e3440', bg2:'#3b4252', card:'#3b4252', hover:'#434c5e', text:'#eceff4', text2:'#d8dee9', muted:'#636f84', border:'#434c5e', ac:'#88c0d0', ac2:'#6db0c2', acl:'#3b4252' }
  },
  solarized: { name: 'Book',
    light: { bg:'#fff8e8', bg2:'#f7edd6', card:'#fffaf0', hover:'#f1e4c8', text:'#3f372d', text2:'#6b5d4b', muted:'#a6967f', border:'#eadcc3', ac:'#a8815d', ac2:'#8d6f52', acl:'#ead8c2' },
    dark:  { bg:'#211c18', bg2:'#2b241e', card:'#2b241e', hover:'#352c24', text:'#f2e8d8', text2:'#c9bba7', muted:'#8d7d68', border:'#3c332a', ac:'#c2a07a', ac2:'#aa8964', acl:'#3a2f27' }
  },
  rose: { name: 'Rózsa',
    light: { bg:'#fff1f2', bg2:'#ffe4e6', card:'#ffffff', hover:'#ffd6da', text:'#1e0a0c', text2:'#7b3040', muted:'#c08090', border:'#fecdd3', ac:'#e11d48', ac2:'#be123c', acl:'#ffe4e6' },
    dark:  { bg:'#1a0a0e', bg2:'#2d1420', card:'#2d1420', hover:'#3d1a2a', text:'#fecdd3', text2:'#fda4af', muted:'#9f1239', border:'#3d1a2a', ac:'#fb7185', ac2:'#f43f5e', acl:'#2d1420' }
  },
  mono: { name: 'Mono',
    light: { bg:'#ffffff', bg2:'#f0f0f0', card:'#ffffff', hover:'#e8e8e8', text:'#111111', text2:'#444444', muted:'#888888', border:'#dedede', ac:'#444444', ac2:'#222222', acl:'#e5e5e5' },
    dark:  { bg:'#111111', bg2:'#1e1e1e', card:'#1e1e1e', hover:'#2a2a2a', text:'#eeeeee', text2:'#aaaaaa', muted:'#555555', border:'#2a2a2a', ac:'#888888', ac2:'#666666', acl:'#2a2a2a' }
  }
};
const SWATCHES = ['#2563eb','#7c3aed','#db2777','#e11d48','#ea580c','#ca8a04','#16a34a','#0891b2'];
const FEED_COLORS = ['#ef4444','#f97316','#eab308','#22c55e','#14b8a6','#3b82f6','#8b5cf6','#ec4899'];
const DEFAULT_FEEDS = [
  { url: 'https://telex.hu/rss',            name: 'Telex',     color: '#ef4444' },
  { url: 'https://444.hu/feed',              name: '444',       color: '#3b82f6' },
  { url: 'https://hvg.hu/rss',               name: 'HVG',       color: '#22c55e' },
  { url: 'https://24.hu/feed/',              name: '24.hu',     color: '#14b8a6' }
];
const SUGGESTIONS = [
  { label: 'Telex',     url: 'https://telex.hu/rss' },
  { label: '444',       url: 'https://444.hu/feed' },
  { label: 'HVG',       url: 'https://hvg.hu/rss' },
  { label: '24.hu',     url: 'https://24.hu/feed/' },
  { label: 'Portfolio', url: 'https://www.portfolio.hu/rss/all.xml' },
  { label: 'Qubit',     url: 'https://qubit.hu/feed' },
  { label: 'Forbes',    url: 'https://forbes.hu/feed/' },
  { label: 'Euronews',  url: 'https://feeds.euronews.com/euronews/hu/home' }
];
const S = {
  feeds:        [],
  articles:     [],
  readLater:    [],
  activeUrl:    null,
  activeSpecialView: null,
  layout:       'magazine',
  theme:        'auto',
  preset:       'default',
  customAccent:    null,
  fontSize:        16,
  activeCategory:  null,
  ytChannels:    [],
  ytPerChannel:  3,
  ytMaxChannels: 5,
  ytColumns:     3,
  ytRows:        1,
  ytSortMode:    'channel',
  ytMiniCorner:  'tr',
  ytMiniSize:    'm',
  showYoutube:   true,
  sectionView:   false,
  flipFrontCover: false,
  readerMode:    'fullscreen',
  showArticleMore: true,
  articleMoreColumns: 3,
  articleMoreRows: 1,
  lastUpdated:   null,
  showWeather:   true,
  showF1:        false,
  showReadLater: true,
  showShare:     true,
  showSpeech:    false
};
const articleMap = {};
const extractedArticleCache = new Map();
const articleExtractionFailures = new Map();
const extractingArticlePromises = new Map();
let ytVideos = [];
const ytVideoMap = {};
let ytLoading = false;
let ytLoadProgress = 0;
let ytRefreshState = 'idle';
let ytLoadRequestId = 0;
let ytActiveVideoId = null;
let ytReturnScrollLeft = 0;
let ytPlayer = null;
let ytMiniEngaged = false;
let ytPlaybackIntent = false;
let ytApiPromise = null;
let ytPlaybackStartedAt = 0;
let ytLastKnownTime = 0;
let ytMiniCollapsed = false;
function ytCacheSignature() {
  return 'yt-cache-v2:' + JSON.stringify(
    (S.ytChannels || []).map(ch => `${ch.idType || 'id'}:${ch.id}`).sort()
  );
}
const Store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch(e) { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch(e) {} }
};
const YT_CHANNELS_KEY = 'flux_yt';
const YT_CHANNELS_BACKUP_KEY = 'flux_yt_backup';
const YT_CHANNELS_META_KEY = 'flux_yt_meta';
function normalizeYtChannels(value) {
  if (!Array.isArray(value)) return null;
  const seen = new Set();
  return value.filter(channel => {
    if (!channel || typeof channel.id !== 'string' || !channel.id.trim()) return false;
    const key = `${channel.idType || 'id'}:${channel.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function ytChannelsSignature(channels) {
  return JSON.stringify(channels.map(channel => `${channel.idType || 'id'}:${channel.id}`));
}
function cachedYtChannels() {
  const cache = Store.get('flux_yt_cache', null);
  if (!Array.isArray(cache?.videos) || !cache.videos.length) return [];
  const types = new Map();
  try {
    const entries = JSON.parse(String(cache.sig || '').replace(/^yt-cache-v2:/, ''));
    if (Array.isArray(entries)) entries.forEach(entry => {
      const splitAt = String(entry).indexOf(':');
      if (splitAt > 0) types.set(String(entry).slice(splitAt + 1), String(entry).slice(0, splitAt));
    });
  } catch(e) {}
  const channels = [];
  const seen = new Set();
  cache.videos.forEach(video => {
    const id = typeof video?.channelId === 'string' ? video.channelId.trim() : '';
    if (!id || seen.has(id)) return;
    seen.add(id);
    channels.push({
      id,
      name: typeof video.channelName === 'string' && video.channelName.trim() ? video.channelName.trim() : id,
      idType: types.get(id) || (/^UC[A-Za-z0-9_-]{22}$/.test(id) ? 'id' : /^https?:\/\//.test(id) ? 'url' : 'handle')
    });
  });
  return channels;
}
function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
const SETTINGS_KEYS = ['layout','theme','preset','customAccent','fontSize','activeUrl','ytPerChannel','ytMaxChannels','ytColumns','ytRows','ytSortMode','ytMiniCorner','ytMiniSize','showYoutube','sectionView','flipFrontCover','readerMode','showArticleMore','articleMoreColumns','articleMoreRows','lastUpdated','showWeather','showF1','showReadLater','showShare','showSpeech'];
const SECTION_RULES = [
  { id: 'kozelet',  label: 'Közélet',  keys: ['belfold', 'kozelet', 'politika', 'valasztas', 'kormany', 'onkormanyzat'] },
  { id: 'kulfold',  label: 'Külföld',  keys: ['kulfold', 'vilag', 'europa', 'eu', 'usa', 'ukrajna', 'oroszorszag'] },
  { id: 'gazdasag', label: 'Gazdaság', keys: ['gazdasag', 'uzlet', 'penz', 'penzugy', 'tozsde', 'makro', 'vallalat', 'ingatlan'] },
  { id: 'tech',     label: 'Technológia', keys: ['tech', 'technologia', 'tudomany', 'digital', 'ai', 'mesterséges intelligencia', 'hardver', 'szoftver'] },
  { id: 'kultura',  label: 'Kultúra',  keys: ['kultura', 'film', 'zene', 'konyv', 'szinhaz', 'media'] },
  { id: 'sport',    label: 'Sport',    keys: ['sport', 'foci', 'forma-1', 'formula-1', 'f1', 'tenisz'] },
  { id: 'eletmod',  label: 'Életmód',  keys: ['eletmod', 'egeszseg', 'gasztro', 'utazas', 'otthon', 'auto'] },
  { id: 'velemeny', label: 'Vélemény', keys: ['velemeny', 'publicisztika', 'kommentar', 'elemzes', 'interju'] }
];
const MAGAZINE_TOPIC_INSERTS = [
  { id: 'gazdasag', label: 'Gazdaság', subtitle: 'piacok, cégek, pénz' },
  { id: 'tech', label: 'Technológia', subtitle: 'digitális világ és tudomány' }
];
function saveSettings() {
  Store.set('flux_s', Object.fromEntries(SETTINGS_KEYS.map(k => [k, S[k]])));
}
function saveFeeds()      { Store.set('flux_f', S.feeds); }
function saveYtChannels({ allowEmpty = false } = {}) {
  const channels = normalizeYtChannels(S.ytChannels) || [];
  const stored = normalizeYtChannels(Store.get(YT_CHANNELS_KEY, null));
  if (!channels.length && stored?.length && !allowEmpty) {
    S.ytChannels = stored;
    return false;
  }
  if (channels.length) {
    Store.set(YT_CHANNELS_BACKUP_KEY, { version: 1, savedAt: new Date().toISOString(), channels });
  }
  Store.set(YT_CHANNELS_KEY, channels);
  Store.set(YT_CHANNELS_META_KEY, {
    version: 1,
    count: channels.length,
    signature: ytChannelsSignature(channels),
    emptyIsIntentional: !channels.length && allowEmpty
  });
  S.ytChannels = channels;
  return true;
}
function loadYtChannelsFromStorage() {
  const stored = normalizeYtChannels(Store.get(YT_CHANNELS_KEY, null));
  const meta = Store.get(YT_CHANNELS_META_KEY, null);
  const backup = normalizeYtChannels(Store.get(YT_CHANNELS_BACKUP_KEY, null)?.channels) || [];
  const primaryDiffersFromMeta = stored && meta?.signature
    && ytChannelsSignature(stored) !== meta.signature
    && ytChannelsSignature(backup) === meta.signature;
  const primaryLooksLost = !meta?.emptyIsIntentional
    && (stored === null || (!stored.length && meta?.count > 0) || primaryDiffersFromMeta);
  S.ytChannels = primaryLooksLost && backup.length ? backup : (stored || []);
  if (!S.ytChannels.length && !meta?.emptyIsIntentional) S.ytChannels = cachedYtChannels();
  if (S.ytChannels.length) saveYtChannels();
}
function saveArticles()   { Store.set('flux_art', S.articles); }
function saveReadLater()  { Store.set('flux_read_later', S.readLater); }
function isArticleCacheFresh() {
  const ts = Date.parse(S.lastUpdated || '');
  return Number.isFinite(ts) && Date.now() - ts < ARTICLE_CACHE_TTL;
}
function loadStorage() {
  const s = Store.get('flux_s', {});
  Object.assign(S, {
    layout: s.layout || 'magazine',
    theme: s.theme || 'auto',
    preset: s.preset || 'default',
    customAccent: s.customAccent || null,
    fontSize: s.fontSize === 15 ? 16 : (s.fontSize || 16),
    activeUrl: s.activeUrl || null,
    ytPerChannel: s.ytPerChannel || 3,
    ytMaxChannels: s.ytMaxChannels || 5,
    ytColumns: clampInt(s.ytColumns, 1, 4, 3),
    ytRows: clampInt(s.ytRows, 1, 4, 1),
    ytSortMode: s.ytSortMode === 'time' ? 'time' : 'channel',
    ytMiniCorner: ['tl','tr','bl','br'].includes(s.ytMiniCorner) ? s.ytMiniCorner : 'tr',
    ytMiniSize: ['s','m','l'].includes(s.ytMiniSize) ? s.ytMiniSize : 'm',
    showYoutube: s.showYoutube !== false,
    sectionView: s.sectionView === true,
    flipFrontCover: s.flipFrontCover === true,
    readerMode: s.readerMode || 'fullscreen',
    showArticleMore: s.showArticleMore !== false,
    articleMoreColumns: clampInt(s.articleMoreColumns, 1, 4, 3),
    articleMoreRows: clampInt(s.articleMoreRows, 1, 4, 1),
    lastUpdated: s.lastUpdated || null,
    showWeather: s.showWeather !== false,
    showF1: s.showF1 === true,
    showReadLater: s.showReadLater !== false,
    showShare: s.showShare !== false,
    showSpeech: s.showSpeech === true
  });
  const f = Store.get('flux_f', null);
  S.feeds = (f && f.length) ? f : [...DEFAULT_FEEDS];
  if (!localStorage.getItem('flux_f')) saveFeeds();
  loadYtChannelsFromStorage();
  const arts = Store.get('flux_art', []);
  S.articles = Array.isArray(arts) ? arts.map(a => ({ ...a, date: new Date(a.date ?? NaN) })) : [];
  const readLater = Store.get('flux_read_later', []);
  S.readLater = Array.isArray(readLater) ? readLater.map(item => ({
    ...item,
    article: item.article ? { ...item.article, date: new Date(item.article.date) } : null
  })).filter(item => item.id && item.article) : [];
}
const Theme = {
  apply() {
    const dark = S.theme === 'dark' || (S.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-preset', S.preset);
    const root = document.documentElement;
    const p = PRESETS[S.preset];
    const c = dark ? p.dark : p.light;
    root.style.setProperty('--bg',       c.bg);
    root.style.setProperty('--bg2',      c.bg2);
    root.style.setProperty('--bg-card',  c.card);
    root.style.setProperty('--bg-hover', c.hover);
    root.style.setProperty('--text',     c.text);
    root.style.setProperty('--text2',    c.text2);
    root.style.setProperty('--muted',    c.muted);
    root.style.setProperty('--border',   c.border);
    const ac  = S.customAccent || c.ac;
    const ac2 = S.customAccent ? this._shade(S.customAccent, -20) : c.ac2;
    const acl = S.customAccent ? this._shade(S.customAccent, 90)  : c.acl;
    root.style.setProperty('--ac',  ac);
    root.style.setProperty('--ac2', ac2);
    root.style.setProperty('--acl', acl);
    root.style.setProperty('--font-size-base', S.fontSize + 'px');
    root.style.setProperty('--bg-nav', c.bg);
    document.documentElement.style.backgroundColor = c.bg;
    document.body.style.backgroundColor = c.bg;
    root.style.colorScheme = dark ? 'dark' : 'light';
    // Keep one persistent browser theme hint instead of removing it mid-switch.
    let themeColor = document.getElementById('themeColorMeta');
    if (!themeColor) {
      themeColor = document.createElement('meta');
      themeColor.name = 'theme-color';
      themeColor.id = 'themeColorMeta';
      document.head.appendChild(themeColor);
    }
    themeColor.content = c.bg;
    this._syncUI();
  },
  _shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) + amt, g = ((n >> 8) & 0xff) + amt, b = (n & 0xff) + amt;
    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));
    return '#' + [r,g,b].map(v => v.toString(16).padStart(2,'0')).join('');
  },
  _syncUI() {
    document.documentElement.dataset.readLaterEnabled = S.showReadLater ? 'true' : 'false';
    document.documentElement.dataset.shareEnabled = S.showShare ? 'true' : 'false';
    document.documentElement.dataset.speechEnabled = S.showSpeech ? 'true' : 'false';
    document.querySelectorAll('.mode-btn[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === S.theme));
    document.querySelectorAll('.reader-mode-btn[data-reader-mode]').forEach(b => b.classList.toggle('active', b.dataset.readerMode === S.readerMode));
    document.querySelectorAll('[data-setting]').forEach(input => {
      if (input.type === 'checkbox' && input.dataset.setting in S) input.checked = !!S[input.dataset.setting];
    });
    document.querySelectorAll('.preset-card').forEach(b => b.classList.toggle('active', b.dataset.preset === S.preset));
    document.querySelectorAll('.swatch').forEach(b => b.classList.toggle('active', b.dataset.color === S.customAccent));
    const sl = $('fontSlider'); if (sl) sl.value = S.fontSize;
    updateReadLaterNav();
    updateLayoutBtns();
  }
};
const Fetcher = {
  _cache: new Map(),
  async get(url, bust = false) {
    const cached = this._cache.get(url);
    if (!bust && cached && Date.now() - cached.ts < CACHE_TTL) return cached.data;
    const articles = (await this._fetchAny(url, bust) || [])
      .sort((a, b) => b.date - a.date)
      .slice(0, FEED_ARTICLE_LIMIT);
    this._cache.set(url, { data: articles, ts: Date.now() });
    return articles;
  },
  async _fetchAny(url, bust) {
    const complete = await this._viaFeedApi(url, bust).catch(() => null);
    if (complete?.length) return complete;
    const attempts = [
      () => this._direct(url, bust),
      () => this._viaCorsproxy(url, bust),
      () => this._viaAllorigins(url, bust),
      () => this._viaRss2json(url, bust)
    ];
    return Promise.any(attempts.map(fn => fn().then(a => a?.length ? a : Promise.reject())))
      .catch(() => null);
  },
  async _fromText(url, bust, load) { return this._parseXML(await load(cacheBustUrl(url, bust)), url); },
  async _viaFeedApi(url, bust = false) {
    const cb = bust ? '&_=' + Date.now() : '';
    const r = await fetchT(FEED_API + encodeURIComponent(url) + '&content=1' + cb, { cache: 'no-store' }, 12000);
    if (!r.ok) throw new Error('http');
    const d = await r.json();
    if (!d.content) throw new Error('empty');
    return this._parseXML(d.content, url);
  },
  _direct(url, bust = false) {
    return this._fromText(url, bust, async feedUrl => {
      const r = await fetchT(feedUrl, { cache: 'no-store' });
      if (!r.ok) throw new Error('http');
      return r.text();
    });
  },
  async _viaRss2json(url, bust = false) {
    const cb = bust ? '&_=' + Date.now() : '';
    const r = await fetchT(RSS2JSON + encodeURIComponent(url) + cb, { cache: 'no-store' });
    if (!r.ok) throw new Error('http');
    const d = await r.json();
    if (d.status !== 'ok') throw new Error(d.message);
    return d.items.map(i => ({
      id:         i.guid || i.link || i.title,
      title:      normalizeText(i.title || ''),
      desc:       normalizeText(this._strip(i.description || '')).slice(0, 500),
      content:    i.content || i.description || '',
      url:        i.link || '',
      image:      i.thumbnail || i.enclosure?.link || this._img(i.content || i.description || ''),
      date:       new Date(i.pubDate),
      author:     normalizeText(i.author || i.creator || ''),
      categories: i.categories || [],
      feedUrl:    url
    }));
  },
  _viaCorsproxy(url, bust = false) {
    return this._fromText(url, bust, async feedUrl => {
      const r = await fetchT(CORSPROXY + encodeURIComponent(feedUrl), { cache: 'no-store' });
      if (!r.ok) throw new Error('http');
      return r.text();
    });
  },
  _viaAllorigins(url, bust = false) {
    return this._fromText(url, bust, async feedUrl => {
      const r = await fetchT(ALLORIGINS + encodeURIComponent(feedUrl), { cache: 'no-store' });
      if (!r.ok) throw new Error('http');
      return (await r.json()).contents;
    });
  },
  _parseXML(xml, feedUrl) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return [...doc.querySelectorAll('item, entry')].map(el => {
      const qs = s => el.querySelector(s)?.textContent?.trim() || '';
      const link = this._xmlText(el, ['link']) || el.querySelector('link')?.getAttribute('href') || '';
      const desc = this._xmlText(el, ['description', 'summary']);
      const content = this._xmlText(el, ['content:encoded', 'encoded', 'content']) || desc;
      const enc = this._xmlAttr(el, ['enclosure'], 'url') || this._xmlAttr(el, ['enclosure'], 'thumbnail');
      const media = this._xmlAttr(el, ['media:content', 'media:thumbnail'], 'url');
      const author = qs('dc\\:creator') || el.querySelector('author > name')?.textContent?.trim() || qs('author');
      return {
        id:         qs('guid') || qs('id') || link,
        title:      normalizeText(qs('title')),
        desc:       normalizeText(this._strip(desc)).slice(0, 500),
        content:    content,
        url:        link,
        image:      enc || media || this._img(content || desc),
        date:       this._parseXMLDate(el),
        author:     normalizeText(author),
        categories: [...el.querySelectorAll('category')].map(c => c.textContent.trim()).filter(Boolean),
        feedUrl
      };
    });
  },
  _parseXMLDate(el) {
    // A nonempty but invalid RSS date must not hide a valid Atom/DC alternative.
    for (const name of ['pubDate', 'published', 'updated', 'date']) {
      for (const node of [...el.children].filter(child => child.localName === name)) {
        const raw = node.textContent.trim();
        if (!raw) continue;
        // Some feeds use a bare RFC timezone Z, which Safari does not parse.
        const date = new Date(raw.replace(/\s+Z$/i, ' +0000'));
        if (Number.isFinite(date.getTime())) return date;
      }
    }
    return new Date(NaN);
  },
  _xmlText(el, names) {
    for (const name of names) {
      const found = el.getElementsByTagName(name)[0] || el.querySelector(name.replace(':', '\\:'));
      const text = found?.textContent?.trim();
      if (text) return text;
    }
    return '';
  },
  _xmlAttr(el, names, attr) {
    for (const name of names) {
      const found = el.getElementsByTagName(name)[0] || el.querySelector(name.replace(':', '\\:'));
      const value = found?.getAttribute(attr);
      if (value) return value;
    }
    return '';
  },
  _strip(html) {
    const d = document.createElement('div');
    d.innerHTML = html;
    return d.textContent || '';
  },
  _img(html) {
    const src = html.match(/<img\b[^>]*(?:src|data-src|data-original)=["']([^"']+)["']/i)?.[1]
      || html.match(/<img\b[^>]*srcset=["']([^"']+)["']/i)?.[1]?.split(',')[0]?.trim().split(/\s+/)[0];
    return src ? this._cleanImg(src) : null;
  },
  _cleanImg(src) {
    const url = decodeEntities(String(src || '').trim());
    return url.startsWith('//') ? 'https:' + url : url;
  },
  bust(url) { this._cache.delete(url); }
};
const ChevronIcon = '<svg class="chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>';
// A deterministic edition from the visible feed; it never consumes the normal pages.
function flipFrontCoverSelection(articles) {
  const unique = [...new Map(articles.map(a => [aid(a), a])).values()];
  if (!unique.length) return null;
  const candidates = unique.slice(0, 12);
  const lead = candidates.find(a => a.image && a.title?.length >= 25 && a.title.length <= 130)
    || candidates.find(a => a.image) || unique[0];
  const rest = unique.filter(a => aid(a) !== aid(lead));
  const teasers = [];
  for (const a of [...rest.filter(a => a.feedUrl !== lead.feedUrl), ...rest]) {
    if (teasers.length === 2) break;
    if (a.title && a.title.length <= 130 && !teasers.some(b => aid(b) === aid(a))) teasers.push(a);
  }
  return { lead, teasers };
}
const Renderer = {
  _topicPools: new Map(),
  render(articles, layout = S.layout) {
    const el = $('content');
    const isFlip = layout === 'flip';
    hideFlipOverlay();
    flipOverlayKey = '';
    el.classList.toggle('flip-view', isFlip);
    currentArticleIds = articles.map(aid);
    if (!articles.length) {
      el.innerHTML = `<div class="state-box"><div class="icon">📭</div><div class="title">Nincsenek cikkek</div><div class="desc">A feed üres vagy nem töltődött be.</div></div>`;
      return;
    }
    articles.forEach(a => { articleMap[aid(a)] = a; });
    el.innerHTML = (this['_' + layout] || this._magazine).call(this, articles);
    setupMagazineTopics();
    if (isFlip) requestAnimationFrame(setupFlipView);
  },
  _feedName(url)  { return S.feeds.find(f => f.url === url)?.name || DEFAULT_FEEDS.find(f => f.url === url)?.name || ''; },
  _timeLabel(d) {
    if (!d || isNaN(d)) return '';
    const time = d.toLocaleTimeString('hu-HU', { hour: 'numeric', minute: '2-digit' });
    const dayStart = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const days = Math.round((dayStart(new Date()) - dayStart(d)) / 86400000);
    if (days <= 0) return time;
    if (days === 1) return `tegnap ${time}`;
    return `${['V', 'H', 'K', 'SZE', 'CS', 'P', 'SZO'][d.getDay()]} ${time}`;
  },
  _section(cls, items, render) { return items.length ? `<div class="${cls}">${items.map(render).join('')}</div>` : ''; },
  _desc(a, cls) { return a.desc ? `<div class="${cls}">${e(a.desc)}</div>` : ''; },
  _metaHtml(a, sourceCls, opts = {}) {
    const feed = a.feedName || this._feedName(a.feedUrl);
    return this._metaParts(a, feed, opts).map((part, i) =>
      `${i ? '<span class="meta-sep" aria-hidden="true"></span>' : ''}<span${part === feed && sourceCls ? ` class="${sourceCls}"` : ''}>${e(part)}</span>`
    ).join('');
  },
  _metaParts(a, feed, opts = {}) {
    const seen = new Set();
    const full = opts.full === true;
    const parts = full ? [this._timeLabel(a.date), feed, a.author, this._category(a)] : [this._timeLabel(a.date), feed];
    return parts.map(v => normalizeText(v || '')).filter(v => {
      const key = v.toLowerCase();
      if (!v || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  },
  _category(a) {
    const categories = Array.isArray(a.categories) ? a.categories : String(a.categories || '').split(',');
    return categories.map(normalizeText).find(c =>
      c && c.length <= 40 && /[A-Za-zÀ-ž]/.test(c) && !/^https?:/i.test(c) && !/^(uncategorized|egyéb)$/i.test(c)
    ) || '';
  },
  _meta(a, sourceCls) { return this._metaHtml(a, sourceCls); },
  _readerMeta(a, sourceCls) { return this._metaHtml(a, sourceCls, { full: true }); },
  _rawImg(a, imgCls, noCls, hideTarget = 'this') {
    return a.image
      ? `<img class="${imgCls}" src="${e(a.image)}" alt="" loading="lazy" onerror="${hideTarget}.style.display='none'">`
      : `<div class="${noCls}">📰</div>`;
  },
  _ixImg(a, imgCls, noCls, wrapCls = '') {
    return `<div class="ix-img-wrap${wrapCls ? ' ' + wrapCls : ''}">${this._rawImg(a, imgCls, noCls, 'this.parentNode')}</div>`;
  },
  _card(a, type = 'ix', opt) {
    const id = aid(a);
    const defs = {
      grid: () => `<div class="card" data-id="${id}">${this._rawImg(a, 'card-img', 'card-no-img')}<div class="card-body"><div class="card-meta">${this._meta(a, 'card-source')}</div><div class="card-title">${e(a.title)}</div>${this._desc(a, 'card-desc')}</div></div>`,
      list: () => `<div class="list-item${isUnreadReadLater(id) ? ' unread-saved' : ''}" data-id="${id}">${this._rawImg(a, 'list-thumb', 'list-no-thumb')}<div class="list-body"><div class="list-title">${e(a.title)}</div>${this._desc(a, 'list-desc')}<div class="list-meta">${this._meta(a, 'list-source')}</div></div></div>`,
      ix: () => `<div class="ix-card" data-id="${id}">${this._ixImg(a, 'ix-card-img', 'ix-card-nobg')}<div class="ix-card-title">${e(a.title)}</div>${this._desc(a, 'ix-card-desc')}<div class="ix-card-time">${this._meta(a, 'ix-card-source')}</div></div>`,
      fill: () => `<div class="ix-text-fill" data-id="${id}"><div class="ix-tf-title">${e(a.title)}</div>${this._desc(a, 'ix-tf-desc')}</div>`,
      heroMini: () => `<div class="ix-hero-mini" data-id="${id}">${this._rawImg(a, 'ix-hero-mini-img', 'ix-hero-mini-nobg')}<div class="ix-hero-mini-body"><div class="ix-hero-mini-title">${e(a.title)}</div>${this._desc(a, 'ix-hero-mini-desc')}<div class="ix-hero-mini-meta">${this._meta(a, 'ix-hero-mini-source')}</div></div></div>`,
      mini: () => `<div class="ix-mini" data-id="${id}">${this._ixImg(a, 'ix-mini-img', 'ix-mini-nobg')}<div class="ix-mini-title">${e(a.title)}</div><div class="ix-mini-time">${this._meta(a, 'ix-mini-source')}</div></div>`,
      strip: withImg => `<div class="ix-strip-item" data-id="${id}">${withImg && a.image ? this._rawImg(a, 'ix-strip-img', '') : ''}<div class="ix-strip-body"><div class="ix-strip-title">${e(a.title)}</div><div class="ix-strip-meta">${this._meta(a, 'ix-strip-source')}</div></div></div>`,
      spot: () => `<div class="ix-spot-card" data-id="${id}"><div class="ix-spot-img-side"><div class="ix-spot-img-clip">${this._rawImg(a, 'ix-spot-img', 'ix-spot-nobg', 'this.parentNode')}</div></div><div class="ix-spot-body"><div class="ix-spot-title">${e(a.title)}</div>${this._desc(a, 'ix-spot-desc')}<div class="ix-spot-time">${this._meta(a, 'ix-spot-source')}</div></div></div>`,
      reader: () => `<div class="reader-item" data-id="${id}"><div class="reader-item-head"><div class="reader-item-info"><div class="reader-title">${e(a.title)}</div><div class="reader-meta">${this._readerMeta(a, 'reader-source')}</div></div>${ChevronIcon}</div></div>`
    };
    return defs[type](opt);
  },
  _grid(articles) { return this._section('grid-layout', articles, a => this._card(a, 'grid')); },
  _list(articles) { return this._section('list-layout', articles, a => this._card(a, 'list')); },
  _reader(articles) { return this._section('reader-layout', articles, a => this._card(a, 'reader')); },
  _flipStory(a, role = 'support', eager = false) {
    const id = aid(a);
    const media = a.image
      ? `<img src="${e(flipImageChoices.get(flipImageKey(a))?.src || a.image)}" data-flip-original="${e(a.image)}" alt="" loading="${eager ? 'eager' : 'lazy'}" onload="improveFlipImage(this).catch(() => {})" onerror="flipImageFallback(this)">`
      : '<span aria-hidden="true">FLUX</span>';
    return `<div class="flip-story flip-story-${role}" data-id="${id}">
      <div class="flip-story-media${a.image ? '' : ' no-image'}">${media}</div>
      <div class="flip-story-copy">
        <div class="flip-story-meta">${this._meta(a, 'flip-story-source')}</div>
        <div class="flip-story-title">${e(a.title)}</div>
        ${this._desc(a, 'flip-story-desc')}
      </div>
    </div>`;
  },
  _flipTextStory(a, index, rows, total) {
    const id = aid(a);
    const row = index % rows;
    const column = Math.floor(index / rows);
    const itemsInColumn = Math.min(rows, total - column * rows);
    const side = row % 2 ? 'right' : 'left';
    const tone = parseInt(id.slice(1), 36) % 6;
    return `<div class="flip-story flip-story-text square-${side}${row === itemsInColumn - 1 ? ' is-column-last' : ''}" data-id="${id}">
      <span class="flip-text-square tone-${tone}" aria-hidden="true"></span>
      <div class="flip-text-title">${e(a.title)}</div>
    </div>`;
  },
  _flipPage(page, index, total) {
    const isTextPage = page.template === 'text';
    const pageNumber = `<span class="flip-page-number" aria-label="${index + 1}. oldal, összesen ${total}">${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>`;
    const roles = page.template === 'cover'
      ? ['lead', 'tile', 'tile']
      : page.template === 'feature'
        ? ['feature']
        : page.items.map(() => 'brief');
    const stories = isTextPage
      ? page.items.map((a, i) => this._flipTextStory(a, i, page.rows, page.items.length)).join('')
      : page.items.map((a, i) => this._flipStory(a, roles[i], index < 2)).join('');
    const isSectionPage = page.template === 'briefs' && !!page.heading;
    const heading = page.template === 'briefs' || isTextPage
      ? `<div class="flip-briefs-heading${isSectionPage ? ' is-section' : ''}"><span>${e(page.heading || (isTextPage ? 'Röviden' : 'Hírek'))}</span></div>`
      : '';
    const textClass = isTextPage ? ` text-columns-${page.columns}` : '';
    const briefsClass = page.imagesLeft ? ' briefs-images-left' : '';
    const textStyle = isTextPage ? ` style="--flip-text-rows:${page.rows};--flip-text-columns:${page.columns}"` : '';
    return `<section class="flip-page template-${page.template}${textClass}${briefsClass}" data-flip-anchor="${e(aid(page.items[0]))}"${textStyle}>
      <div class="flip-page-stage">${heading}${pageNumber}<div class="flip-page-grid">${stories}</div></div>
    </section>`;
  },
  _flipFrontCover(articles, total) {
    const edition = flipFrontCoverSelection(articles);
    if (!edition) return '';
    const { lead, teasers } = edition;
    const photo = lead.image ? `<div class="flip-cover-photo" data-id="${aid(lead)}"><img src="${e(flipImageChoices.get(flipImageKey(lead))?.src || lead.image)}" data-flip-original="${e(lead.image)}" alt="" loading="eager" onload="improveFlipImage(this).catch(() => {})" onerror="flipImageFallback(this)"></div>` : '';
    const issued = new Date(S.lastUpdated || Date.now());
    const date = Number.isNaN(issued.getTime()) ? new Date() : issued;
    const dateLabel = date.toLocaleDateString('hu-HU', { year:'numeric', month:'long', day:'numeric' });
    const dayLabel = date.toLocaleDateString('hu-HU', { weekday:'long' });
    return `<section class="flip-page flip-page-frontcover" data-flip-anchor="frontcover" aria-label="Flux címlap">
      <div class="flip-page-stage"><div class="flip-front-cover${lead.image ? '' : ' no-photo'}${lead.title.length > 140 ? ' is-long-title' : ''}">
        ${photo}<div class="flip-cover-scrim" aria-hidden="true"></div>
        <header class="flip-cover-head"><div class="flip-cover-masthead">FLUX</div><div class="flip-cover-edition"><span>${e(dateLabel)}</span><span>${e(dayLabel)}</span></div></header>
        <div class="flip-cover-copy">
          <button type="button" class="flip-cover-lead" data-id="${aid(lead)}"><span class="flip-cover-kicker">${e(this._category(lead) || lead.feedName || this._feedName(lead.feedUrl))}</span><span class="flip-cover-title">${e(lead.title)}</span></button>
          <div class="flip-cover-teasers">${teasers.map(a => `<button type="button" class="flip-cover-teaser" data-id="${aid(a)}"><span class="flip-cover-kicker">${e(this._category(a) || a.feedName || this._feedName(a.feedUrl))}</span><span class="flip-cover-teaser-title">${e(a.title)}</span></button>`).join('')}</div>
        </div>
        <footer class="flip-cover-foot"><button type="button" data-cover-next aria-label="Tovább az első híroldalra"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg><span>Tovább a hírekhez</span></button><span class="flip-page-number" aria-label="Borító, utána ${total} oldal">00 / ${String(total).padStart(2, '0')}</span></footer>
      </div></div>
    </section>`;
  },
  _flip(articles) {
    const pages = [];
    const pool = articles.filter(a => a.image);
    const textArticles = articles.filter(a => !a.image);
    const pattern = [
      { template: 'cover', count: 3 },
      { template: 'feature', count: 1 },
      { template: 'briefs', count: 3 }
    ];
    const usedSectionIds = new Set();
    let briefsImagesLeft = false;
    let patternIndex = 0;
    while (pool.length) {
      const spec = pattern[patternIndex++ % pattern.length];
      const items = [];
      const sources = new Set();
      let heading = '';
      if (spec.template === 'briefs' && S.sectionView) {
        const windowItems = pool.slice(0, 40);
        const groups = SECTION_RULES
          .map(rule => ({ rule, items: windowItems.filter(a => primarySectionRule(a)?.id === rule.id) }))
          .filter(candidate => candidate.items.length >= 3)
          .sort((a, b) => windowItems.indexOf(a.items[0]) - windowItems.indexOf(b.items[0]));
        let group = groups.find(candidate => !usedSectionIds.has(candidate.rule.id));
        if (!group && groups.length) {
          usedSectionIds.clear();
          group = groups[0];
        }
        if (group) {
          usedSectionIds.add(group.rule.id);
          heading = group.rule.label;
          group.items.slice(0, 3).forEach(item => {
            items.push(item);
            pool.splice(pool.indexOf(item), 1);
          });
        }
      }
      while (pool.length && items.length < spec.count) {
        const windowSize = Math.min(20, pool.length);
        let pick = pool.slice(0, windowSize).findIndex(a => a.image && !sources.has(a.feedUrl));
        if (pick < 0) pick = pool.slice(0, windowSize).findIndex(a => !sources.has(a.feedUrl));
        if (pick < 0) pick = 0;
        const [item] = pool.splice(pick, 1);
        items.push(item);
        sources.add(item.feedUrl);
      }
      const imagesLeft = spec.template === 'briefs' && briefsImagesLeft;
      if (spec.template === 'briefs') briefsImagesLeft = !briefsImagesLeft;
      pages.push({ type: 'stories', template: spec.template, heading, imagesLeft, items });
    }
    const textSpec = flipTextPageSpec();
    flipTextLayoutMode = textSpec.mode;
    for (let i = 0; i < textArticles.length; i += textSpec.count) {
      pages.push({
        type: 'stories',
        template: 'text',
        heading: 'Röviden',
        items: textArticles.slice(i, i + textSpec.count),
        rows: textSpec.rows,
        columns: textSpec.columns
      });
    }
    if (S.showYoutube) pages.splice(Math.min(1, pages.length), 0, { type: 'youtube' });
    const total = pages.length;
    const cover = S.flipFrontCover ? this._flipFrontCover(articles, total) : '';
    return `<div class="flip-layout">${cover}${pages.map((page, index) => page.type === 'youtube'
      ? `<section class="flip-page flip-page-youtube" data-flip-anchor="youtube">
          <div class="flip-page-stage" data-flip-youtube>
            <div class="flip-briefs-heading is-section"><span>YOUTUBE</span></div>
            <span class="flip-page-number" aria-label="${index + 1}. oldal, összesen ${total}">${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
          </div>
        </section>`
      : this._flipPage(page, index, total)
    ).join('')}</div>`;
  },
  _footer(articles) {
    const updated = S.lastUpdated ? new Date(S.lastUpdated) : null;
    const feedCount = new Set(articles.map(a => a.feedUrl).filter(Boolean)).size;
    const parts = [`${feedCount} feed`, `${articles.length} cikk`];
    if (updated && !isNaN(updated)) parts.push(`frissítve ${updated.toLocaleTimeString('hu-HU', { hour:'2-digit', minute:'2-digit' })}`);
    return `<footer class="ix-footer"><button class="ix-footer-brand" type="button"><span class="ix-footer-mark"></span>Flux</button>${parts.map(p => `<span class="ix-footer-sep">·</span><span>${e(p)}</span>`).join('')}</footer>`;
  },
  _magazine(articles) {
    this._topicPools.clear();
    const used = new Set();
    const pool = [...articles.filter(a => a.image), ...articles.filter(a => !a.image)];
    let idx = 0;
    const take = n => {
      const items = [];
      while (idx < pool.length && items.length < n) {
        const item = pool[idx++];
        if (!item || used.has(aid(item))) continue;
        used.add(aid(item));
        items.push(item);
      }
      return items;
    };
    const topicBox = topic => {
      if (!S.sectionView) return '';
      const html = this._magazineTopicBox(articles, topic, used);
      return html || '';
    };
    const [hero] = take(1);
    if (!hero) return '';
    const heroHtml = `<div class="ix-hero" data-id="${aid(hero)}">${this._ixImg(hero, 'ix-hero-img', 'ix-hero-nobg', 'hero-wrap')}<div class="ix-hero-body"><div class="ix-hero-title">${e(hero.title)}</div>${this._desc(hero, 'ix-hero-desc')}<div class="ix-hero-time">${this._meta(hero, 'ix-hero-source')}</div></div></div>`;
    const side = take(4);
    const heroSep = '<div class="ix-hero-separator"><span></span><span></span><span></span></div>';
    const rowSep = '<div class="ix-section-separator"><span></span><span></span><span></span></div>';
    const hasYoutubeSlot = S.showYoutube && S.ytChannels.length;
    const sideHtml = side.length ? `<div class="ix-hero-cluster"><div class="ix-hero-main">${heroHtml}</div><div class="ix-hero-side"><div class="ix-hero-side-head"><span>FONTOS</span></div>${this._card(side[0], 'ix')}${side.slice(1).map(a => this._card(a, 'heroMini')).join('')}</div></div>${hasYoutubeSlot ? '' : heroSep}` : `<div class="ix-hero-main">${heroHtml}</div>${hasYoutubeSlot ? '' : heroSep}`;
    const rows = [1, 0].map((row, i) => {
      const rowItems = take(4);
      if (rowItems.length < 2) return '';
      const [big, small, ...fills] = rowItems;
      const sideCol = `<div class="ix-col-side">${this._card(small, 'ix')}${fills.map(a => this._card(a, 'fill')).join('')}</div>`;
      const topicHtml = topicBox(MAGAZINE_TOPIC_INSERTS[i]);
      return `<div class="ix-row ${row ? 'row-b' : 'row-a'}">${row ? sideCol + this._card(big, 'ix') : this._card(big, 'ix') + sideCol}</div>${topicHtml || rowSep}`;
    }).join('');
    const trioHtml = this._section('ix-trio', take(3), a => this._card(a, 'ix'));
    const miniHtml = items => this._section('ix-mini-grid', items, a => this._card(a, 'mini'));
    const mini1Html = miniHtml(take(7));
    const rest = pool.slice(idx).filter(a => !used.has(aid(a)));
    const stripItems = rest.slice(-10);
    const mini2Html = miniHtml(rest.slice(0, -10));
    const stripCols = [stripItems.slice(0, 4), stripItems.slice(4, 7), stripItems.slice(7, 10)];
    const stripHtml = stripItems.length ? `<div class="ix-strip">${stripCols.map((col, i) => `<div class="ix-strip-col">${col.map(a => this._card(a, i ? 'strip' : 'strip', !i)).join('')}</div>`).join('')}</div>` : '';
    const stripSep = stripItems.length ? rowSep.replace('ix-section-separator', 'ix-section-separator ix-strip-separator') : '';
    return `<div class="magazine-layout">${sideHtml}${rows}${trioHtml}${mini1Html}${mini2Html}${stripSep}${stripHtml}${this._footer(articles)}</div>`;
  },
  _magazineTopicBox(articles, topic, used) {
    if (!topic) return '';
    const items = articles
      .filter(a => !used.has(aid(a)) && primarySectionRule(a)?.id === topic.id)
      .sort((a, b) => b.date - a.date);
    if (items.length < 2) return '';
    items.forEach(a => used.add(aid(a)));
    this._topicPools.set(topic.id, { items, topic });
    const columns = window.matchMedia('(max-width: 720px)').matches ? 1 : 2;
    return `<section class="ix-topic-section ix-topic-section-${e(topic.id)}" data-topic="${e(topic.id)}" data-topic-columns="${columns}" style="--topic-columns:${columns}">
      <div class="ix-topic-box">
        <div class="ix-topic-box-inner">
          <div class="ix-topic-heading">
            <h2 class="ix-topic-heading-label">${e(topic.label)}</h2>
            <p class="ix-topic-heading-subtitle">${e(topic.subtitle || '')}</p>
          </div>
          <div class="ix-topic-main">${this._topicBody(items, topic, columns)}</div>
        </div>
        ${this._topicTicker(items, topic, columns)}
      </div>
    </section>`;
  },
  _topicBody(items, topic, columns) {
    const { photoItems, miniItems } = this._topicSelection(items, columns);
    const photoRow = photoItems.length
      ? columns === 1 && photoItems.length > 1
        ? `<div class="ix-topic-photo-row ix-topic-photo-carousel" role="region" aria-label="${e(topic.label)} kiemelt cikkei"><div class="ix-topic-photo-track">${photoItems.map(a => this._topicPhotoItem(a)).join('')}</div></div><button class="ix-topic-photo-dots" type="button" data-topic-next aria-label="Következő kiemelt cikk, jelenleg 1 / ${photoItems.length}">${photoItems.map((_, i) => `<span class="ix-topic-photo-dot${i === 0 ? ' is-active' : ''}" aria-hidden="true"></span>`).join('')}</button>`
        : `<div class="ix-topic-photo-row">${photoItems.map(a => this._topicPhotoItem(a)).join('')}</div>`
      : '';
    return `${photoItems.length ? `<div class="ix-topic-photo-area">${photoRow}</div>` : ''}${miniItems.length ? `<div class="ix-topic-mini-row">${miniItems.map(a => this._topicMiniItem(a)).join('')}</div>` : ''}`;
  },
  _topicSelection(items, columns) {
    const photos = items.filter(a => a.image);
    const photoCount = columns === 1 && photos.length < 6
      ? 1
      : columns === 3 ? (photos.length >= 6 ? 6 : 3) : 4;
    const miniCount = columns === 3 ? 3 : 4;
    return {
      photoItems: photos.slice(0, photoCount),
      miniItems: photos.slice(photoCount, photoCount + miniCount)
    };
  },
  _topicTicker(items, topic, columns) {
    const { photoItems, miniItems } = this._topicSelection(items, columns);
    const imageIds = new Set([...photoItems, ...miniItems].map(aid));
    const textItems = items.filter(a => !imageIds.has(aid(a)));
    const tickerRepeats = textItems.length ? Math.max(1, Math.ceil(Math.max(2600, window.innerWidth) / (textItems.length * 180))) : 0;
    const tickerItem = (a, clone) => `<${clone ? 'div' : 'button'} class="ix-topic-link" ${clone ? 'aria-hidden="true"' : 'type="button"'} data-id="${aid(a)}"><span class="ix-topic-link-title">${e(a.title)}</span><span class="ix-topic-link-meta">${this._meta(a, 'ix-topic-link-source')}</span></${clone ? 'div' : 'button'}>`;
    const tickerItems = textItems.map(a => tickerItem(a, false)).join('');
    const tickerCloneItems = textItems.map(a => tickerItem(a, true)).join('');
    const tickerPrimaryCopies = tickerCloneItems.repeat(Math.max(0, tickerRepeats - 1));
    const tickerLoopCopies = tickerCloneItems.repeat(tickerRepeats);
    return textItems.length ? `<div class="ix-topic-ticker" role="region" aria-label="${e(topic.label)} további cikkei" tabindex="0"><div class="ix-topic-ticker-track"><div class="ix-topic-ticker-group">${tickerItems}${tickerPrimaryCopies}</div><div class="ix-topic-ticker-group" aria-hidden="true">${tickerLoopCopies}</div></div></div>` : '';
  },
  _topicPhotoItem(a) {
    return `<div class="ix-topic-photo-item" data-id="${aid(a)}">${this._ixImg(a, 'ix-topic-photo-img', 'ix-topic-photo-nobg')}<div class="ix-topic-photo-title">${e(a.title)}</div><div class="ix-topic-photo-meta">${this._meta(a, 'ix-topic-photo-source')}</div></div>`;
  },
  _topicMiniItem(a) {
    return `<div class="ix-topic-mini-item" data-id="${aid(a)}">${this._rawImg(a, 'ix-topic-mini-img', 'ix-topic-mini-nobg')}<div class="ix-topic-mini-body"><div class="ix-topic-mini-title">${e(a.title)}</div><div class="ix-topic-mini-meta">${this._meta(a, 'ix-topic-mini-source')}</div></div></div>`;
  }
};
let magazineTopicResizeObserver = null;
const magazineTickerStates = new Map();
const magazineTickerReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let magazineTickerFrame = 0;
let magazineTickerLastTime = 0;
const magazineTickerObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    const state = magazineTickerStates.get(entry.target);
    if (state) state.visible = entry.isIntersecting;
  });
  resumeMagazineTickers();
});
function paintMagazineTicker(state) {
  if (!state.width) return;
  state.position = ((state.position % state.width) + state.width) % state.width;
  state.track.style.transform = `translate3d(${-state.position}px, 0, 0)`;
}
function resumeMagazineTickers() {
  if (magazineTickerFrame || document.hidden || activeArticleMode || magazineTickerReducedMotion.matches) return;
  if (![...magazineTickerStates.values()].some(state => state.visible && state.ticker.isConnected)) return;
  magazineTickerLastTime = 0;
  magazineTickerFrame = requestAnimationFrame(advanceMagazineTickers);
}
function advanceMagazineTickers(now) {
  magazineTickerFrame = 0;
  if (document.hidden || activeArticleMode || magazineTickerReducedMotion.matches) return;
  const elapsed = magazineTickerLastTime ? Math.min(.05, (now - magazineTickerLastTime) / 1000) : 0;
  magazineTickerLastTime = now;
  let moving = false;
  magazineTickerStates.forEach((state, ticker) => {
    if (!ticker.isConnected) {
      magazineTickerObserver.unobserve(ticker);
      magazineTickerStates.delete(ticker);
      return;
    }
    if (!state.visible) return;
    moving = true;
    if (state.pointer?.dragging) return;
    state.position += (40 + state.boost) * elapsed;
    state.boost *= Math.exp(-elapsed / .65);
    if (Math.abs(state.boost) < .5) state.boost = 0;
    paintMagazineTicker(state);
  });
  if (moving) magazineTickerFrame = requestAnimationFrame(advanceMagazineTickers);
}
function setupMagazineTickers(content) {
  magazineTickerStates.forEach((state, ticker) => {
    if (!ticker.isConnected) {
      magazineTickerObserver.unobserve(ticker);
      magazineTickerStates.delete(ticker);
    }
  });
  content.querySelectorAll('.ix-topic-ticker').forEach(ticker => {
    const existing = magazineTickerStates.get(ticker);
    if (existing) {
      existing.width = existing.track.firstElementChild.getBoundingClientRect().width;
      paintMagazineTicker(existing);
      return;
    }
    const track = ticker.querySelector('.ix-topic-ticker-track');
    const state = { ticker, track, width: track.firstElementChild.getBoundingClientRect().width, position: 0, boost: 0, visible: false, pointer: null, suppressClickUntil: 0 };
    magazineTickerStates.set(ticker, state);
    magazineTickerObserver.observe(ticker);
    ticker.addEventListener('pointerdown', ev => {
      if (magazineTickerReducedMotion.matches || !ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      state.pointer = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, lastX: ev.clientX, time: ev.timeStamp, velocity: 0, dragging: false };
      state.boost = 0;
    });
    ticker.addEventListener('pointermove', ev => {
      const pointer = state.pointer;
      if (!pointer || pointer.id !== ev.pointerId) return;
      const dx = ev.clientX - pointer.x;
      const dy = ev.clientY - pointer.y;
      if (!pointer.dragging) {
        if (Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx)) { state.pointer = null; return; }
        if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(dy)) return;
        pointer.dragging = true;
        ticker.setPointerCapture(ev.pointerId);
        ticker.classList.add('is-dragging');
      }
      const delta = pointer.lastX - ev.clientX;
      const elapsed = Math.max(8, ev.timeStamp - pointer.time);
      pointer.velocity = pointer.velocity * .35 + Math.max(-1400, Math.min(1400, delta * 1000 / elapsed)) * .65;
      state.position += delta;
      pointer.lastX = ev.clientX;
      pointer.time = ev.timeStamp;
      ev.preventDefault();
      paintMagazineTicker(state);
    });
    const release = ev => {
      const pointer = state.pointer;
      if (!pointer || pointer.id !== ev.pointerId) return;
      if (pointer.dragging) {
        state.suppressClickUntil = performance.now() + 400;
        state.boost = ev.type === 'pointercancel' || ev.timeStamp - pointer.time > 120 ? 0 : Math.max(-360, Math.min(360, pointer.velocity - 40));
        if (ticker.hasPointerCapture(ev.pointerId)) ticker.releasePointerCapture(ev.pointerId);
      }
      state.pointer = null;
      ticker.classList.remove('is-dragging');
      resumeMagazineTickers();
    };
    ticker.addEventListener('pointerup', release);
    ticker.addEventListener('pointercancel', release);
    ticker.addEventListener('lostpointercapture', ev => {
      // Touch implicitly captures the pressed title. Its release bubbles when
      // capture moves to the ticker; only losing the ticker's own capture ends a drag.
      if (ev.target === ticker) release(ev);
    });
    ticker.addEventListener('click', ev => {
      if (performance.now() < state.suppressClickUntil) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
    ticker.addEventListener('wheel', ev => {
      if (magazineTickerReducedMotion.matches) return;
      const delta = ev.deltaX || (ev.shiftKey ? ev.deltaY : 0);
      if (!delta || (!ev.shiftKey && Math.abs(ev.deltaY) > Math.abs(ev.deltaX))) return;
      ev.preventDefault();
      const pixels = delta * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? ticker.clientWidth : 1);
      state.position += pixels;
      state.boost = Math.max(-360, Math.min(360, pixels * 10));
      paintMagazineTicker(state);
      resumeMagazineTickers();
    }, { passive: false });
    ticker.addEventListener('scroll', () => {
      // Focus restoration must not add native scrolling to the translated loop.
      if (!magazineTickerReducedMotion.matches && ticker.scrollLeft) ticker.scrollLeft = 0;
    }, { passive: true });
  });
  resumeMagazineTickers();
}
document.addEventListener('visibilitychange', resumeMagazineTickers);
window.addEventListener('pageshow', resumeMagazineTickers);
magazineTickerReducedMotion.addEventListener('change', () => {
  magazineTickerStates.forEach(state => {
    state.boost = 0;
    state.track.style.transform = magazineTickerReducedMotion.matches ? '' : `translate3d(${-state.position}px, 0, 0)`;
  });
  resumeMagazineTickers();
});
function fitMagazineTopicHeading(section) {
  const heading = section.querySelector('.ix-topic-heading');
  const label = heading?.querySelector('.ix-topic-heading-label');
  const subtitle = heading?.querySelector('.ix-topic-heading-subtitle');
  if (!heading || !label || !subtitle) return;
  const style = getComputedStyle(heading);
  const verticalSpace = heading.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    - subtitle.getBoundingClientRect().height - parseFloat(style.rowGap || style.gap);
  const horizontalSpace = heading.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  if (verticalSpace < 30 || horizontalSpace < 30) return;
  const mobile = window.matchMedia('(max-width: 720px)').matches;
  let low = 18;
  let high = mobile ? 68 : 100;
  for (let i = 0; i < 8; i++) {
    const size = (low + high) / 2;
    label.style.fontSize = `${size}px`;
    const bounds = label.getBoundingClientRect();
    if (bounds.height <= verticalSpace - 6 && bounds.width <= horizontalSpace - 4) low = size;
    else high = size;
  }
  label.style.fontSize = `${low}px`;
}
function setupMagazineTopics() {
  magazineTopicResizeObserver?.disconnect();
  const content = $('content');
  if (!content?.querySelector('.ix-topic-section[data-topic]')) return;
  let frame = 0;
  const update = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      content.querySelectorAll('.ix-topic-section[data-topic]').forEach(section => {
        const pool = Renderer._topicPools.get(section.dataset.topic);
        const photoArea = section.querySelector('.ix-topic-photo-area');
        const main = section.querySelector('.ix-topic-main');
        if (!pool || !photoArea || !main) return;
        const available = photoArea.clientWidth;
        const minimum = parseFloat(getComputedStyle(section).getPropertyValue('--topic-tile-min')) || 180;
        const maxColumns = window.matchMedia('(max-width: 720px)').matches ? 1 : 3;
        let columns = Math.max(1, Math.min(maxColumns, Math.floor((available + 14) / (minimum + 14))));
        if (columns === 3 && pool.items.filter(item => item.image).length < 3) columns = 2;
        if (columns !== Number(section.dataset.topicColumns)) {
          section.dataset.topicColumns = String(columns);
          section.style.setProperty('--topic-columns', columns);
          main.innerHTML = Renderer._topicBody(pool.items, pool.topic, columns);
          const ticker = section.querySelector('.ix-topic-ticker');
          const tickerHtml = Renderer._topicTicker(pool.items, pool.topic, columns);
          if (ticker) ticker.outerHTML = tickerHtml;
          else section.querySelector('.ix-topic-box')?.insertAdjacentHTML('beforeend', tickerHtml);
        }
        fitMagazineTopicHeading(section);
      });
      setupMagazineTickers(content);
    });
  };
  update();
  document.fonts?.ready.then(update);
  magazineTopicResizeObserver = new ResizeObserver(update);
  magazineTopicResizeObserver.observe(content);
}
// Shared small, CDN-cached analysis images for visible counters and Reader controls.
const flipContrastImages = new Map();
function flipContrastImage(url) {
  if (flipContrastImages.has(url)) return flipContrastImages.get(url);
  const promise = new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = '/api/contrast-image?image=' + encodeURIComponent(url);
  });
  flipContrastImages.set(url, promise);
  if (flipContrastImages.size > 80) flipContrastImages.delete(flipContrastImages.keys().next().value);
  return promise;
}
    function analyzeFlipNumberPixels(data, offset) {
      let total = 0;
      let totalSquared = 0;
      let bright = 0;
      const histogram = new Uint16Array(32);
      const pixelCount = 64 * 24;
      for (let index = offset; index < offset + pixelCount * 4; index += 4) {
        const luminance = data[index] * 0.2126 + data[index + 1] * 0.7152 + data[index + 2] * 0.0722;
        total += luminance;
        totalSquared += luminance * luminance;
        if (luminance >= 200) bright += 1;
        histogram[Math.min(31, Math.floor(luminance / 8))] += 1;
      }
      const mean = total / pixelCount;
      let accumulated = 0;
      let upperBrightness = 0;
      for (let bin = 0; bin < histogram.length; bin += 1) {
        accumulated += histogram[bin];
        if (accumulated >= pixelCount * 0.8) {
          upperBrightness = Math.min(255, bin * 8 + 4);
          break;
        }
      }
      return {
        mean,
        upperBrightness,
        deviation: Math.sqrt(Math.max(0, totalSquared / pixelCount - mean * mean)),
        brightRatio: bright / pixelCount
      };
    }

    function flipNumberContrastStyle({ mean, upperBrightness, deviation, brightRatio }) {
      if (mean >= 205 && deviation <= 28 && brightRatio >= 0.7) {
        return {
          ink: "#111111",
          outlineWidth: "0.45px",
          outlineColor: "rgba(255, 255, 255, 0.5)",
          shadowColor: "rgba(255, 255, 255, 0.16)"
        };
      }
      // A bright patch behind a digit must not disappear into a darker average.
      const brightness = Math.max(mean, upperBrightness * 0.9);
      const level = Math.max(0, Math.min(1, (brightness - 75) / 140));
      const lightSupport = level * level * (3 - 2 * level);
      const texture = Math.max(0, Math.min(1, (deviation - 24) / 80));
      const edgeStrength = Math.min(0.75, 0.15 + 0.5 * lightSupport + 0.1 * texture);
      const shadowStrength = Math.min(0.62, 0.06 + 0.49 * lightSupport + 0.07 * texture);
      return {
        ink: "#ffffff",
        outlineWidth: `${(0.35 + 0.55 * lightSupport + 0.15 * texture).toFixed(2)}px`,
        outlineColor: `rgba(0, 0, 0, ${edgeStrength.toFixed(2)})`,
        shadowColor: `rgba(0, 0, 0, ${shadowStrength.toFixed(2)})`
      };
    }

    function setFlipNumberContrast(label, analysis) {
      if (!label?.style?.setProperty) return;
      const style = flipNumberContrastStyle(analysis);
      label.style.setProperty("--flip-number-ink", style.ink);
      label.style.setProperty("--flip-number-outline-width", style.outlineWidth);
      label.style.setProperty("--flip-number-outline-color", style.outlineColor);
      label.style.setProperty("--flip-number-shadow-color", style.shadowColor);
    }


async function updateFlipNumberContrast(page) {
  if (!page?.isConnected) return;
  const label = page.querySelector('.flip-page-number');
  if (!label) return;
  const onPhoto = page.classList.contains('template-cover') ||
    (page.classList.contains('template-feature') && matchMedia('(max-width: 600px)').matches);
  if (!onPhoto) { label.removeAttribute('style'); return; }
  const range = document.createRange();
  range.selectNodeContents(label);
  const textRect = range.getBoundingClientRect();
  if (!textRect.width) return;
  const x = textRect.left + textRect.width / 2;
  const y = textRect.top + textRect.height / 2;
  const photo = [...page.querySelectorAll('.flip-story-media img')].find(image => {
    const r = image.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
  if (!photo) return;
  const source = photo.currentSrc || photo.src;
  const analysisImage = await flipContrastImage(source);
  if (!analysisImage || !page.isConnected || !page.classList.contains('is-current') || (photo.currentSrc || photo.src) !== source) return;
  const imageRect = photo.getBoundingClientRect();
  if (range.getBoundingClientRect().left !== textRect.left || !imageRect.width || !imageRect.height) {
    requestAnimationFrame(() => updateFlipNumberContrast(page));
    return;
  }
  const scale = Math.max(imageRect.width / analysisImage.naturalWidth, imageRect.height / analysisImage.naturalHeight);
  const cropX = (analysisImage.naturalWidth - imageRect.width / scale) / 2;
  const cropY = (analysisImage.naturalHeight - imageRect.height / scale) / 2;
  const left = Math.max(imageRect.left, textRect.left - 4);
  const top = Math.max(imageRect.top, textRect.top - 4);
  const width = Math.min(imageRect.right, textRect.right + 4) - left;
  const height = Math.min(imageRect.bottom, textRect.bottom + 4) - top;
  if (width <= 0 || height <= 0) return;
  try {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(analysisImage, cropX + (left - imageRect.left) / scale,
      cropY + (top - imageRect.top) / scale, width / scale, height / scale, 0, 0, 64, 24);
    setFlipNumberContrast(label, analyzeFlipNumberPixels(ctx.getImageData(0, 0, 64, 24).data, 0));
    // Prepared turn copies must use the same treatment as the original page.
    flipOverlayKey = ''; flipPreparedPair = null;
  } catch { /* The static CSS treatment remains readable if sampling fails. */ }
}

// Higher-resolution news images belong only to Flip; RSS/Reader data stays untouched.
const flipImageChoices = new Map();
const flipImageCandidates = new Map();
const flipImageProbes = new Map();
function flipImageKey(article) { return `${article.url}|${article.image}`; }
function probeFlipImage(src) {
  if (!src) return Promise.resolve(null);
  if (!flipImageProbes.has(src)) {
    const promise = new Promise(resolve => {
      const image = new Image();
      const timer = setTimeout(() => resolve(null), 7000);
      image.onload = async () => {
        try { await image.decode(); } catch { clearTimeout(timer); resolve(null); return; }
        clearTimeout(timer);
        resolve({ src, width: image.naturalWidth, height: image.naturalHeight });
      };
      image.onerror = () => { clearTimeout(timer); resolve(null); };
      image.src = src;
    });
    flipImageProbes.set(src, promise);
    if (flipImageProbes.size > 160) flipImageProbes.delete(flipImageProbes.keys().next().value);
  }
  return flipImageProbes.get(src);
}
async function findFlipImage(article) {
  const key = flipImageKey(article);
  if (!flipImageCandidates.has(key)) {
    const promise = (async () => {
      // This is HVG's observed full article-image profile, preserving the image ID.
      const hvg = String(article.image || '').replace(/^(https:\/\/img\.hvg\.hu\/Img\/)64092e40-39ef-4e7c-88f1-4e482711b139\//i, (_, prefix) => `${prefix}8133bb77-3fc3-490f-b374-cb198a0455cc/`);
      if (hvg !== article.image) {
        const direct = await probeFlipImage(hvg);
        if (direct) return direct;
      }
      const cached = getRecentMapValue(extractedArticleCache, articleRequestKey(article.url))?.image;
      const src = cached || await fetchT('/api/feed-image?url=' + encodeURIComponent(article.url), { cache: 'force-cache' }, 7500)
        .then(r => r.ok ? r.json() : null).then(data => data?.image).catch(() => null);
      return src && src !== article.image ? probeFlipImage(src) : null;
    })();
    flipImageCandidates.set(key, promise);
    if (flipImageCandidates.size > 160) flipImageCandidates.delete(flipImageCandidates.keys().next().value);
  }
  return flipImageCandidates.get(key);
}
function flipImageFallback(image) {
  const original = image.dataset.flipOriginal;
  if (original && image.getAttribute('src') !== original) {
    const article = articleMap[image.closest('[data-id]')?.dataset.id];
    if (article) {
      const key = flipImageKey(article);
      flipImageChoices.delete(key);
      flipImageCandidates.set(key, Promise.resolve(null));
    }
    image.dataset.flipUpgradeFailed = '1';
    image.src = original;
    return;
  }
  image.parentNode.classList.add('no-image');
  image.remove();
}
function applyFlipImageChoice(image, candidate) {
  const page = image.closest('.flip-page');
  if (!page || !image.isConnected || !$('content')?.contains(image) || S.layout !== 'flip' ||
      flipAnimating || flipGesture || flipRewinding || flipGhosts.size ||
      (page.classList.contains('is-current') && page.dataset.flipImagePresented)) return;
  if (image.getAttribute('src') === candidate.src) return;
  image.src = candidate.src;
  // The next turn rebuilds its faces from the same decoded source as the real page.
  flipOverlayKey = ''; flipPreparedPair = null;
  if (page.classList.contains('is-current')) requestAnimationFrame(() => updateFlipNumberContrast(page));
}
function applyHiddenFlipImageChoices() {
  $('content')?.querySelectorAll('.flip-page:not(.is-current) img[data-flip-original]').forEach(image => {
    const article = articleMap[image.closest('[data-id]')?.dataset.id];
    const candidate = article && flipImageChoices.get(flipImageKey(article));
    if (candidate && !image.dataset.flipUpgradeFailed) applyFlipImageChoice(image, candidate);
  });
}
async function improveFlipImage(image, measurement = image) {
  const page = image.closest('.flip-page');
  const content = $('content');
  if (S.layout !== 'flip' || flipRewinding || !page || !content.contains(image) ||
      !measurement.complete || !measurement.naturalWidth || image.dataset.flipQualityBusy || image.dataset.flipUpgradeFailed) return;
  const article = articleMap[image.closest('[data-id]')?.dataset.id];
  if (!article?.url || !article.image) return;
  // Turn copies provide layout sizes for the hidden neighbour, without 3D scaling.
  const rect = { width: measurement.clientWidth, height: measurement.clientHeight };
  if (!rect.width || !rect.height) return;
  const coverage = Math.min(measurement.naturalWidth / rect.width, measurement.naturalHeight / rect.height);
  if (coverage >= Math.min(window.devicePixelRatio || 1, 2)) return;
  const key = flipImageKey(article);
  if (flipImageChoices.get(key)?.src === image.getAttribute('src')) return;
  image.dataset.flipQualityBusy = '1';
  try {
    const candidate = flipImageChoices.get(key) || await findFlipImage(article);
    if (!candidate) return;
    const newCoverage = Math.min(candidate.width / rect.width, candidate.height / rect.height);
    if (newCoverage <= coverage * 1.1) return;
    flipImageChoices.set(key, candidate);
    if (flipImageChoices.size > 160) flipImageChoices.delete(flipImageChoices.keys().next().value);
    applyFlipImageChoice(image, candidate);
  } finally {
    delete image.dataset.flipQualityBusy;
  }
}
function improveFlipPageImages(page, copy = page) {
  const measurements = copy?.querySelectorAll('.flip-story-media img[data-flip-original]') || [];
  page?.querySelectorAll('.flip-story-media img[data-flip-original]').forEach((image, index) =>
    improveFlipImage(image, measurements[index] || image).catch(() => {}));
}

let flipResizeTimer = 0;
let flipTextLayoutMode = '';
let flipOverlay = null;
let flipOverlayKey = '';
let flipPreparedPair = null;
const flipGhosts = new Set();
let flipPageIndex = 0;
let flipGesture = null;
let flipAnimating = false;
let flipRewinding = false;
let flipCoverFontState = 'idle';
let flipCoverFontFitPending = false;
let flipWheelDelta = 0;
let flipWheelLastTime = 0;
let flipWheelGestureActive = false;
let flipAnimationTimer = 0;
let flipNativeTurn = null;
let flipRewindPairs = null;
let flipPrimeToken = 0;
let flipHalfHeight = 0;
let flipPerspective = 0;
const FLIP_COMMIT_PROGRESS = .25;
const FLIP_CAST_SHADOW_SIZE = 72;
const FLIP_WHEEL_THRESHOLD = 48;
const FLIP_WHEEL_GESTURE_GAP = 180;
const FLIP_REWIND_MAX_TURNS = 10;
const FLIP_REWIND_BUDGET = 1800;
function flipTextPageSpec() {
  if (window.innerWidth > 900) return { mode: 'desktop', count: 8, rows: 4, columns: 2 };
  if (window.innerHeight <= 700) return { mode: 'compact', count: 5, rows: 5, columns: 1 };
  return { mode: 'mobile', count: 6, rows: 6, columns: 1 };
}
// Each row is either one full-width video or a pair of small videos.
// Only counts that cannot be composed from 3 and 5 use a filling exception.
function flipYoutubePatternPlan(count) {
  const plans = Array(count + 1).fill(null);
  plans[0] = { counts: [], exceptions: 0 };
  for (let total = 1; total <= count; total += 1) {
    for (const size of [3, 5, 4, 2, 1]) {
      const previous = plans[total - size];
      if (!previous) continue;
      const candidate = {
        counts: [...previous.counts, size],
        exceptions: previous.exceptions + (size === 3 || size === 5 ? 0 : 1)
      };
      const current = plans[total];
      if (!current || candidate.exceptions < current.exceptions ||
          (candidate.exceptions === current.exceptions && candidate.counts.length < current.counts.length)) {
        plans[total] = candidate;
      }
    }
  }
  const variants = {
    1: [[1]],
    2: [[1, 1]],
    3: [[1, 2], [2, 1]],
    4: [[1, 2, 1]],
    5: [[1, 2, 2], [2, 1, 2], [2, 2, 1]]
  };
  const used = {};
  // Keep the exceptional page last; preserve video order within the plan.
  return plans[count].counts.sort((a, b) => Number(![3, 5].includes(a)) - Number(![3, 5].includes(b))).map(size => {
    const index = used[size] || 0;
    used[size] = index + 1;
    const rows = variants[size][index % variants[size].length];
    return {
      id: rows.join('-'),
      rowTracks: rows.map(columns => `minmax(0, ${columns === 1 && size !== 4 ? 'var(--yt-feature-weight, 1.9fr)' : '1fr'})`).join(' '),
      tiles: rows.flatMap((columns, row) => Array.from({ length: columns }, (_, column) => ({
        column: column + 1, row: row + 1, span: columns === 1 ? 2 : 1,
        size: columns === 1 ? 'large' : 'small'
      })))
    };
  });
}
function currentFlipAnchor() {
  if (S.layout !== 'flip') return null;
  const content = $('content');
  const pages = [...content.querySelectorAll('.flip-page')];
  if (!pages.length) return null;
  const index = Math.max(0, Math.min(pages.length - 1, flipPageIndex));
  const page = pages[index];
  if (page.dataset.flipAnchor === 'frontcover') return 'frontcover';
  return page.querySelector('[data-id]')?.dataset.id || page.dataset.flipAnchor || null;
}
function restoreFlipAnchor(anchor) {
  if (!anchor || S.layout !== 'flip') return;
  const content = $('content');
  const story = [...content.querySelectorAll('.flip-story[data-id]')].find(item => item.dataset.id === anchor);
  const page = story?.closest('.flip-page') || [...content.querySelectorAll('.flip-page')].find(item => item.dataset.flipAnchor === anchor);
  if (!page) return;
  const pages = [...content.querySelectorAll('.flip-page')];
  setFlipPage(pages.indexOf(page));
}
function ensureFlipOverlay() {
  if (flipOverlay) return flipOverlay;
  flipOverlay = document.createElement('div');
  flipOverlay.className = 'flip-turn-overlay';
  flipOverlay.setAttribute('aria-hidden', 'true');
  flipOverlay.innerHTML = `
    <div class="flip-turn-shadow flip-turn-shadow-above"></div>
    <div class="flip-turn-shadow flip-turn-shadow-below"></div>
    <div class="flip-turn-compensator">
      <div class="flip-turn-scene">
        <div class="flip-turn-flap">
          <div class="flip-turn-face flip-turn-front"></div>
          <div class="flip-turn-face flip-turn-back"></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(flipOverlay);
  return flipOverlay;
}
function flipStageClone(page) {
  const wrapper = document.createElement('div');
  wrapper.className = `flip-turn-page-copy ${[...page.classList]
    .filter(name => name !== 'flip-page' && !name.startsWith('is-'))
    .join(' ')}`;
  const clone = page.querySelector('.flip-page-stage').cloneNode(true);
  clone.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  clone.querySelectorAll('iframe, video, script').forEach(node => node.remove());
  clone.querySelectorAll('img').forEach(img => {
    img.loading = 'eager';
    img.decoding = 'sync';
  });
  clone.classList.add('flip-turn-copy');
  clone.setAttribute('inert', '');
  wrapper.appendChild(clone);
  return wrapper;
}
function syncFlipFrontCoverState(sourcePage, targetCopy) {
  const source = sourcePage.querySelector('.flip-front-cover');
  const target = targetCopy?.querySelector('.flip-front-cover');
  if (!source || !target) return;
  // Prepared faces can precede font loading/refitting; use the live cover's geometry.
  if (source.offsetWidth && source.offsetHeight) {
    target.style.width = `${source.offsetWidth}px`;
    target.style.height = `${source.offsetHeight}px`;
  }
  for (const selector of ['.flip-cover-masthead', '.flip-cover-copy', '.flip-cover-title']) {
    const from = source.querySelector(selector);
    const to = target.querySelector(selector);
    if (from && to) { to.style.cssText = from.style.cssText; to.className = from.className; }
  }
}
function syncFlipCloneState(sourcePage, targetCopy) {
  syncFlipFrontCoverState(sourcePage, targetCopy);
  const number = sourcePage.querySelector('.flip-page-number');
  const numberCopy = targetCopy?.querySelector('.flip-page-number');
  if (number && numberCopy) numberCopy.style.cssText = number.style.cssText;
  const imageCopies = targetCopy?.querySelectorAll('img[data-flip-original]') || [];
  sourcePage.querySelectorAll('img[data-flip-original]').forEach((image, index) => {
    if (imageCopies[index] && imageCopies[index].getAttribute('src') !== image.getAttribute('src'))
      imageCopies[index].src = image.getAttribute('src');
  });
  const indicator = sourcePage.querySelector('[data-yt-indicator]');
  const indicatorCopy = targetCopy?.querySelector('[data-yt-indicator]');
  if (indicator && indicatorCopy) {
    const clone = indicator.cloneNode(true);
    clone.classList.add('is-initial');
    clone.querySelector('.yt-indicator-pill').style.transform = getComputedStyle(indicator.querySelector('.yt-indicator-pill')).transform;
    const stops = indicator.querySelectorAll('.yt-indicator-stop');
    clone.querySelectorAll('.yt-indicator-stop').forEach((stop, index) => {
      const source = stops[index];
      stop.style.flexBasis = getComputedStyle(source).flexBasis;
      stop.style.width = getComputedStyle(source).width;
    });
    indicatorCopy.replaceWith(clone);
  }
  const sources = sourcePage.querySelectorAll('[data-flip-scroll-sync]');
  const targets = targetCopy?.querySelectorAll('[data-flip-scroll-sync]') || [];
  sources.forEach((source, index) => {
    const target = targets[index];
    if (!target) return;
    target.scrollLeft = source.scrollLeft;
    target.scrollTop = source.scrollTop;
    const remainingX = source.scrollLeft - target.scrollLeft;
    target.style.setProperty('--flip-scroll-shift-x', `${-remainingX}px`);
  });
}
function syncFlipOverlayState(currentPage, nextPage) {
  syncFlipCloneState(currentPage, flipOverlay.querySelector('.flip-turn-front').firstElementChild);
  syncFlipCloneState(nextPage, flipOverlay.querySelector('.flip-turn-back').firstElementChild);
}
function flipPairKey(currentPage, nextPage, index) {
  return `${index}:${currentPage.dataset.flipAnchor}:${nextPage.dataset.flipAnchor}`;
}
function decodeFlipImages(root) {
  return Promise.all([...root.querySelectorAll('img')].map(img => {
    if (img.decode) return img.decode().catch(() => {});
    if (img.complete) return Promise.resolve();
    return new Promise(resolve => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    });
  }));
}
function prebuildFlipPair(index) {
  if (flipRewinding) return;
  const content = $('content');
  const pages = content ? [...content.querySelectorAll('.flip-page')] : [];
  if (index < 0 || index >= pages.length - 1) return;
  const currentPage = pages[index];
  const nextPage = pages[index + 1];
  const key = flipPairKey(currentPage, nextPage, index);
  if (flipPreparedPair?.key === key || flipOverlayKey === key) return;
  const front = flipStageClone(currentPage);
  const back = flipStageClone(nextPage);
  const holder = document.createElement('div');
  holder.append(front, back);
  flipPreparedPair = { key, front, back };
  decodeFlipImages(holder);
}
function prepareFlipOverlay(currentPage, nextPage, index) {
  const overlay = ensureFlipOverlay();
  const key = flipPairKey(currentPage, nextPage, index);
  const front = overlay.querySelector('.flip-turn-front');
  const back = overlay.querySelector('.flip-turn-back');
  if (flipOverlayKey !== key) {
    flipOverlayKey = key;
    const prepared = flipRewindPairs?.get(key) || (flipPreparedPair?.key === key ? flipPreparedPair : null);
    front.replaceChildren(prepared?.front || flipStageClone(currentPage));
    back.replaceChildren(prepared?.back || flipStageClone(nextPage));
    if (prepared) flipPreparedPair = null;
  }
  syncFlipCloneState(currentPage, front.firstElementChild);
  syncFlipCloneState(nextPage, back.firstElementChild);
}
function setFlipTurnPages(currentPage, nextPage) {
  const pages = currentPage.closest('.flip-layout')?.querySelectorAll('.flip-page') || [];
  pages.forEach(page => page.classList.remove('is-turn-top', 'is-turn-bottom'));
  currentPage.classList.add('is-turn-top');
  nextPage.classList.add('is-turn-bottom');
}
function clearFlipTurnPages() {
  document.querySelectorAll('.flip-page.is-turn-top, .flip-page.is-turn-bottom')
    .forEach(page => page.classList.remove('is-turn-top', 'is-turn-bottom'));
  $('content')?.classList.remove('flip-front-visible', 'flip-back-visible');
}
function positionFlipOverlay(page) {
  const rect = page.getBoundingClientRect();
  page.parentElement.style.setProperty('--flip-page-height', `${rect.height}px`);
  page.parentElement.style.setProperty('--flip-half-height', `${rect.height / 2}px`);
  flipOverlay.style.left = `${rect.left}px`;
  flipOverlay.style.top = `${rect.top}px`;
  flipOverlay.style.width = `${rect.width}px`;
  flipOverlay.style.height = `${rect.height}px`;
  flipOverlay.style.setProperty('--flip-page-height', `${rect.height}px`);
  flipOverlay.style.setProperty('--flip-half-height', `${rect.height / 2}px`);
  flipHalfHeight = rect.height / 2;
  flipPerspective = parseFloat(getComputedStyle(flipOverlay.querySelector('.flip-turn-scene')).perspective) || 0;
}
function applyFlipAngle(overlay, flap, angle, syncContent = false) {
  const depth = flipHalfHeight * Math.sin(angle * Math.PI / 180);
  const scale = flipPerspective ? 1 - depth / flipPerspective : 1;
  overlay.querySelector('.flip-turn-compensator').style.transform = `scaleY(${scale})`;
  flap.style.transform = `rotateX(${angle}deg)`;
  overlay.classList.toggle('is-edge-on', Math.abs(angle - 90) < .5);
  if (syncContent) {
    const content = $('content');
    content?.classList.toggle('flip-front-visible', angle <= 90);
    content?.classList.toggle('flip-back-visible', angle > 90);
  }
}
function setFlipAngle(flap, angle) {
  applyFlipAngle(flipOverlay, flap, angle, true);
}
function applyFlipCastShadow(overlay, angle, direction) {
  const radians = angle * Math.PI / 180;
  const depth = flipHalfHeight * Math.sin(radians);
  const scale = flipPerspective ? 1 - depth / flipPerspective : 1;
  const progress = direction > 0 ? angle / 180 : (180 - angle) / 180;
  const strength = Math.abs(progress * 2 - 1);
  const edgeY = flipHalfHeight + flipHalfHeight * Math.cos(radians) * scale;
  const above = angle > 90;
  const alpha = `calc(var(--flip-cast-shadow-max, .54) * ${strength})`;
  overlay.style.backgroundImage = above
    ? `linear-gradient(to bottom, transparent, rgba(0,0,0,${alpha}) 88%, transparent)`
    : `linear-gradient(to bottom, transparent, rgba(0,0,0,${alpha}) 12%, transparent)`;
  overlay.style.backgroundPosition = `0 ${above ? edgeY - FLIP_CAST_SHADOW_SIZE : edgeY}px`;
}
function setFlipCastShadow(angle, direction) {
  applyFlipCastShadow(flipOverlay, angle, direction);
}
function clearFlipGhosts() {
  flipGhosts.forEach(entry => {
    cancelAnimationFrame(entry.frame);
    entry.animations?.forEach(animation => animation.cancel());
    entry.overlay.remove();
  });
  flipGhosts.clear();
}
function trailFlipOverlay(startAngle, targetAngle, direction, duration) {
  const overlay = flipOverlay.cloneNode(true);
  overlay.classList.add('is-ready', 'is-active', 'flip-turn-ghost');
  overlay.style.zIndex = '89';
  document.body.appendChild(overlay);
  const flap = overlay.querySelector('.flip-turn-flap');
  const entry = { overlay, frame: 0 };
  flipGhosts.add(entry);
  const started = performance.now();
  const animate = now => {
    const progress = Math.min(1, (now - started) / Math.max(40, duration));
    const eased = 1 - Math.pow(1 - progress, 2);
    const angle = startAngle + (targetAngle - startAngle) * eased;
    applyFlipAngle(overlay, flap, angle);
    applyFlipCastShadow(overlay, angle, direction);
    if (progress < 1) entry.frame = requestAnimationFrame(animate);
    else {
      overlay.remove();
      flipGhosts.delete(entry);
      applyHiddenFlipImageChoices();
    }
  };
  entry.frame = requestAnimationFrame(animate);
}
function hideFlipOverlay() {
  if (flipNativeTurn) {
    const turn = flipNativeTurn;
    flipNativeTurn = null;
    clearTimeout(turn.seamTimer);
    clearTimeout(turn.advanceTimer);
    turn.animations.forEach(animation => animation.cancel());
    flipOverlay.classList.remove('is-native-turn');
    turn.done?.(false);
  }
  cancelAnimationFrame(flipAnimationTimer);
  flipAnimationTimer = 0;
  flipOverlay?.classList.remove('is-active');
}
async function primeFlipOverlay() {
  if (S.layout !== 'flip' || flipAnimating || flipRewinding) return;
  applyHiddenFlipImageChoices();
  const content = $('content');
  const pages = [...content.querySelectorAll('.flip-page')];
  if (pages.length < 2) return;
  const token = ++flipPrimeToken;
  const pairIndex = Math.min(flipPageIndex, pages.length - 2);
  const currentPage = pages[pairIndex];
  const nextPage = pages[pairIndex + 1];
  prepareFlipOverlay(currentPage, nextPage, pairIndex);
  positionFlipOverlay(pages[flipPageIndex]);
  const flap = flipOverlay.querySelector('.flip-turn-flap');
  flap.style.transition = 'none';
  const angle = flipPageIndex === pairIndex ? 0 : 180;
  setFlipAngle(flap, angle);
  flipOverlay.style.backgroundImage = 'none';
  flipOverlay.classList.add('is-ready');
  await decodeFlipImages(flipOverlay);
  if (token !== flipPrimeToken || S.layout !== 'flip') return;
  flipOverlay.getBoundingClientRect();
  syncFlipOverlayState(currentPage, nextPage);
  improveFlipPageImages(currentPage, flipOverlay.querySelector('.flip-turn-front'));
  improveFlipPageImages(nextPage, flipOverlay.querySelector('.flip-turn-back'));
  flap.getBoundingClientRect();
}
function setFlipPage(index) {
  const content = $('content');
  const pages = [...content.querySelectorAll('.flip-page')];
  if (!pages.length) return;
  const nextIndex = Math.max(0, Math.min(pages.length - 1, index));
  if (nextIndex !== flipPageIndex) pages[nextIndex].dataset.flipImagePresented = '1';
  flipPageIndex = nextIndex;
  pages.forEach((page, pageIndex) => page.classList.toggle('is-current', pageIndex === flipPageIndex));
  clearFlipTurnPages();
  content.scrollTop = 0;
  // Set the live cover geometry before the browser can paint the new page.
  fitFlipFrontCover(pages[flipPageIndex]);
  requestAnimationFrame(() => {
    if (flipRewinding) return;
    updateFlipNumberContrast(pages[flipPageIndex]);
    improveFlipPageImages(pages[flipPageIndex]);
  });
}
function beginFlipGesture(direction, startY = 0) {
  if (flipAnimating || S.layout !== 'flip') return false;
  const content = $('content');
  const pages = [...content.querySelectorAll('.flip-page')];
  const pairIndex = direction > 0 ? flipPageIndex : flipPageIndex - 1;
  if (pairIndex < 0 || pairIndex >= pages.length - 1) return false;
  const currentPage = pages[pairIndex];
  const nextPage = pages[pairIndex + 1];
  if (currentPage.querySelector('iframe') || nextPage.querySelector('iframe')) return false;
  // Once either face is revealed, keep its image stable until it is hidden again.
  currentPage.dataset.flipImagePresented = '1';
  nextPage.dataset.flipImagePresented = '1';
  prepareFlipOverlay(currentPage, nextPage, pairIndex);
  positionFlipOverlay(pages[flipPageIndex]);
  setFlipTurnPages(currentPage, nextPage);
  // A hidden cover may not have had measurable dimensions when its font loaded.
  // Fit each cover face before synchronizing the turn overlay.
  fitFlipFrontCover(currentPage);
  fitFlipFrontCover(nextPage);
  const angle = direction > 0 ? 0 : 180;
  const flap = flipOverlay.querySelector('.flip-turn-flap');
  flap.style.transition = 'none';
  setFlipAngle(flap, angle);
  setFlipCastShadow(angle, direction);
  flipOverlay.classList.add('is-ready');
  flipOverlay.classList.add('is-active');
  flipOverlay.getBoundingClientRect();
  syncFlipOverlayState(currentPage, nextPage);
  flipGesture = { axis: 'y', direction, pairIndex, startY, progress: 0, angle, lastY: startY, lastTime: 0, velocity: 0 };
  return true;
}
function handleFlipTouchStart(event) {
  if (flipAnimating || event.touches.length !== 1) return;
  const touch = event.touches[0];
  flipGesture = { startX: touch.clientX, startY: touch.clientY, axis: '', direction: 0, progress: 0 };
}
function handleFlipTouchMove(event) {
  if (!flipGesture || event.touches.length !== 1 || flipAnimating) return;
  const touch = event.touches[0];
  const dx = touch.clientX - flipGesture.startX;
  const dy = touch.clientY - flipGesture.startY;
  if (!flipGesture.axis) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
    flipGesture.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (flipGesture.axis === 'x') return;
    const direction = dy < 0 ? 1 : -1;
    const startX = flipGesture.startX;
    const startY = flipGesture.startY;
    if (!beginFlipGesture(direction, startY)) {
      flipGesture = null;
      flushFlipCoverFontFit();
      return;
    }
    flipGesture.startX = startX;
    flipGesture.lastY = touch.clientY;
    flipGesture.lastTime = event.timeStamp || performance.now();
  }
  if (flipGesture.axis !== 'y') return;
  event.preventDefault();
  const now = event.timeStamp || performance.now();
  if (flipGesture.lastTime && now > flipGesture.lastTime) {
    const segmentVelocity = Math.abs(touch.clientY - flipGesture.lastY) / (now - flipGesture.lastTime);
    flipGesture.velocity = flipGesture.velocity
      ? flipGesture.velocity * .65 + segmentVelocity * .35
      : segmentVelocity;
  }
  flipGesture.lastY = touch.clientY;
  flipGesture.lastTime = now;
  // Crossing the touch origin must not restart the same turn in reverse motion.
  const distance = Math.max(0, (flipGesture.startY - touch.clientY) * flipGesture.direction);
  const travel = Math.min(280, Math.max(160, window.innerHeight * .36));
  const progress = Math.min(1, distance / travel);
  flipGesture.progress = progress;
  flipGesture.angle = flipGesture.direction > 0 ? progress * 180 : (1 - progress) * 180;
  const flap = flipOverlay.querySelector('.flip-turn-flap');
  setFlipAngle(flap, flipGesture.angle);
  setFlipCastShadow(flipGesture.angle, flipGesture.direction);
}
function handleFlipTouchEnd() {
  if (!flipGesture) return;
  if (flipGesture.axis !== 'y' || !('pairIndex' in flipGesture)) {
    flipGesture = null;
    flushFlipCoverFontFit();
    return;
  }
  finishFlipGesture(flipGesture.progress > FLIP_COMMIT_PROGRESS);
}
function handleFlipTouchCancel() {
  if (!flipGesture) return;
  if (flipGesture.axis === 'y' && 'pairIndex' in flipGesture) finishFlipGesture(false);
  else { flipGesture = null; flushFlipCoverFontFit(); }
}
function handleFlipWheel(event) {
  if (S.layout !== 'flip' || !event.currentTarget?.classList.contains('flip-view')) return;
  const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
  const delta = event.deltaY * multiplier;
  if (!delta) return;
  event.preventDefault();
  const now = performance.now();
  if (now - flipWheelLastTime > FLIP_WHEEL_GESTURE_GAP) {
    flipWheelDelta = 0;
    flipWheelGestureActive = false;
  }
  flipWheelLastTime = now;
  if (flipAnimating || flipRewinding || flipWheelGestureActive) {
    flipWheelGestureActive = true;
    return;
  }
  if (flipWheelDelta && Math.sign(delta) !== Math.sign(flipWheelDelta)) flipWheelDelta = 0;
  flipWheelDelta += delta;
  if (Math.abs(flipWheelDelta) < FLIP_WHEEL_THRESHOLD) return;
  const direction = flipWheelDelta > 0 ? 1 : -1;
  flipWheelDelta = 0;
  flipWheelGestureActive = true;
  if (!beginFlipGesture(direction)) return;
  finishFlipGesture(true);
}
function finishFlipGesture(complete, options = {}) {
  if (!flipGesture || flipAnimating) return false;
  const gesture = flipGesture;
  const flap = flipOverlay.querySelector('.flip-turn-flap');
  const targetAngle = complete ? (gesture.direction > 0 ? 180 : 0) : (gesture.direction > 0 ? 0 : 180);
  const startAngle = gesture.angle;
  const distanceRatio = Math.abs(targetAngle - startAngle) / 180;
  const velocityFactor = 1 - Math.min(.32, (gesture.velocity || 0) * .18);
  const naturalDuration = (complete ? 110 + 330 * distanceRatio : 100 + 260 * distanceRatio) * velocityFactor;
  const duration = options.duration ?? Math.round(Math.max(110, Math.min(complete ? 360 : 300, naturalDuration)));
  const overlapAt = complete ? (options.overlapAt ?? .62) : 1;
  const startTime = performance.now();
  flipAnimating = true;
  if (complete && !flipRewinding) {
    const followingPair = gesture.direction > 0 ? gesture.pairIndex + 1 : gesture.pairIndex - 1;
    prebuildFlipPair(followingPair);
  }
  flap.style.transition = 'none';
  cancelAnimationFrame(flipAnimationTimer);
  const finish = (trailed = false, keepNativeTrail = false) => {
    if (!keepNativeTrail) {
      setFlipAngle(flap, targetAngle);
      setFlipCastShadow(targetAngle, gesture.direction);
    }
    const targetPage = complete
      ? (gesture.direction > 0 ? gesture.pairIndex + 1 : gesture.pairIndex)
      : flipPageIndex;
    setFlipPage(targetPage);
    const settle = () => {
      hideFlipOverlay();
      flipGesture = null;
      flipAnimating = false;
      flushFlipCoverFontFit();
      improveFlipPageImages($('content')?.querySelector('.flip-page.is-current'));
      if (!flipRewinding) flipWheelGestureActive = false;
      if (options.prime !== false) primeFlipOverlay();
      options.done?.();
    };
    if (options.chain || trailed) settle();
    else requestAnimationFrame(() => requestAnimationFrame(settle));
  };
  if (flipRewinding && typeof flap.animate === 'function') {
    // Precomputed transforms keep the rewind off the per-frame JS/paint path.
    const rotation = [], compensation = [], above = [], below = [];
    for (let i = 0; i <= 48; i++) {
      const offset = i / 48;
      const progress = options.linear ? offset : 1 - Math.pow(1 - offset, 3);
      const angle = startAngle + (targetAngle - startAngle) * progress;
      const radians = angle * Math.PI / 180;
      const scale = flipPerspective ? 1 - flipHalfHeight * Math.sin(radians) / flipPerspective : 1;
      const edgeY = flipHalfHeight + flipHalfHeight * Math.cos(radians) * scale;
      const strength = Math.abs(progress * 2 - 1);
      rotation.push({ offset, transform: `rotateX(${angle}deg)` });
      compensation.push({ offset, transform: `scaleY(${scale})` });
      above.push({ offset, transform: `translateY(${edgeY - FLIP_CAST_SHADOW_SIZE}px)`, opacity: angle > 90 ? strength : 0 });
      below.push({ offset, transform: `translateY(${edgeY}px)`, opacity: angle <= 90 ? strength : 0 });
    }
    const timing = { duration, fill: 'both', easing: 'linear' };
    flipOverlay.style.backgroundImage = 'none';
    flipOverlay.classList.add('is-native-turn');
    const animations = [
      flap.animate(rotation, timing),
      flipOverlay.querySelector('.flip-turn-compensator').animate(compensation, timing),
      flipOverlay.querySelector('.flip-turn-shadow-above').animate(above, timing),
      flipOverlay.querySelector('.flip-turn-shadow-below').animate(below, timing)
    ];
    const turn = { animations, done: options.done };
    const halfwayTime = options.linear ? .5 : 1 - Math.cbrt(.5);
    turn.seamTimer = setTimeout(() => {
      if (flipNativeTurn !== turn) return;
      $('content')?.classList.toggle('flip-front-visible', targetAngle < startAngle);
      $('content')?.classList.toggle('flip-back-visible', targetAngle > startAngle);
    }, duration * halfwayTime);
    flipNativeTurn = turn;
    if (options.chain && overlapAt < 1) {
      turn.advanceTimer = setTimeout(() => {
        if (flipNativeTurn !== turn) return;
        flipNativeTurn = null;
        clearTimeout(turn.seamTimer);
        // Keep the original animated plane running; no cloned trailing page or JS frame loop.
        const overlay = flipOverlay;
        overlay.classList.add('flip-turn-ghost');
        overlay.style.zIndex = '89';
        turn.trail = { overlay, animations, frame: 0 };
        flipGhosts.add(turn.trail);
        flipOverlay = null;
        flipOverlayKey = '';
        finish(true, true);
      }, duration * overlapAt);
    }
    Promise.all(animations.map(animation => animation.finished)).then(() => {
      if (turn.trail) {
        turn.trail.overlay.remove();
        flipGhosts.delete(turn.trail);
        animations.forEach(animation => animation.cancel());
        applyHiddenFlipImageChoices();
        return;
      }
      if (flipNativeTurn !== turn) return;
      flipNativeTurn = null;
      clearTimeout(turn.seamTimer);
      clearTimeout(turn.advanceTimer);
      finish();
      animations.forEach(animation => animation.cancel());
      flipOverlay.classList.remove('is-native-turn');
    }).catch(() => {
      if (turn.trail) {
        turn.trail.overlay.remove();
        flipGhosts.delete(turn.trail);
        return;
      }
      if (flipNativeTurn !== turn) return;
      flipNativeTurn = null;
      clearTimeout(turn.seamTimer);
      clearTimeout(turn.advanceTimer);
      animations.forEach(animation => animation.cancel());
      flipOverlay.classList.remove('is-native-turn');
      options.done?.(false);
    });
    return true;
  }
  const animate = now => {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = options.linear ? progress : 1 - Math.pow(1 - progress, 3);
    const angle = startAngle + (targetAngle - startAngle) * eased;
    gesture.angle = angle;
    setFlipAngle(flap, angle);
    setFlipCastShadow(angle, gesture.direction);
    if (progress < overlapAt) flipAnimationTimer = requestAnimationFrame(animate);
    else if (overlapAt < 1 && progress < 1) {
      trailFlipOverlay(angle, targetAngle, gesture.direction, duration * (1 - progress));
      finish(true);
    }
    else finish();
  };
  flipAnimationTimer = requestAnimationFrame(animate);
  return true;
}
async function rewindFlipToStart() {
  if (S.layout !== 'flip' || flipPageIndex <= 0 || flipAnimating || flipRewinding) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setFlipPage(0);
    primeFlipOverlay();
    return;
  }
  flipRewinding = true;
  const startIndex = flipPageIndex;
  const turnCount = Math.min(startIndex, FLIP_REWIND_MAX_TURNS);
  const sources = Array.from({ length: turnCount }, (_, index) => {
    if (turnCount === 1) return 1;
    return Math.round(startIndex - (startIndex - 1) * index / (turnCount - 1));
  });
  const rewindStarted = performance.now();
  const pages = [...$('content').querySelectorAll('.flip-page')];
  const holder = document.createElement('div');
  flipRewindPairs = new Map();
  for (const source of sources) {
    const current = pages[source - 1], next = pages[source];
    if (!current || !next || current.querySelector('iframe') || next.querySelector('iframe')) continue;
    const front = flipStageClone(current), back = flipStageClone(next);
    holder.append(front, back);
    flipRewindPairs.set(flipPairKey(current, next, source - 1), { front, back });
  }
  // Reuse decoded faces throughout the sequence; never wait indefinitely for a feed image.
  await Promise.race([decodeFlipImages(holder), new Promise(resolve => setTimeout(resolve, 32))]);
  for (let index = 0; index < sources.length; index++) {
    if (S.layout !== 'flip') break;
    if (performance.now() - rewindStarted >= FLIP_REWIND_BUDGET) {
      setFlipPage(0);
      break;
    }
    if (flipPageIndex !== sources[index]) setFlipPage(sources[index]);
    if (!beginFlipGesture(-1)) {
      const previousIndex = flipPageIndex;
      setFlipPage(previousIndex - 1);
      if (flipPageIndex === previousIndex) break;
      continue;
    }
    const lastPage = index === sources.length - 1;
    const rewindProgress = turnCount === 1 ? 1 : index / (turnCount - 1);
    const plannedDuration = Math.round(110 + 260 * rewindProgress * rewindProgress);
    const timeLeft = FLIP_REWIND_BUDGET - (performance.now() - rewindStarted);
    const minimumFutureTime = Math.max(0, sources.length - index - 1) * 40;
    const stepDuration = Math.max(40, Math.min(plannedDuration, timeLeft - minimumFutureTime));
    const completed = await new Promise(resolve => {
      const started = finishFlipGesture(true, {
        duration: stepDuration,
        linear: !lastPage,
        overlapAt: lastPage ? 1 : .6,
        prime: lastPage,
        chain: !lastPage,
        done: completed => resolve(completed !== false)
      });
      if (!started) resolve(false);
    });
    if (!completed) break;
  }
  flipRewinding = false;
  flipRewindPairs = null;
  flushFlipCoverFontFit();
  if (S.layout === 'flip' && flipPageIndex !== 0) {
    setFlipPage(0);
  }
  if (S.layout === 'flip') primeFlipOverlay();
}
// One opaque word mask: overlapping glyphs share one glass surface, never stacked tints.
const flipCoverWordMasks = new Map();
function flipCoverWordMask(masthead) {
  if (!CSS.supports('backdrop-filter', 'blur(1px)') && !CSS.supports('-webkit-backdrop-filter', 'blur(1px)')) return null;
  const type = getComputedStyle(masthead);
  const key = `${type.fontFamily}|${type.fontWeight}`;
  if (flipCoverWordMasks.has(key)) return flipCoverWordMasks.get(key);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx || !('letterSpacing' in ctx)) return null;
  // Work at a fixed high resolution, independent of viewport and device pixel ratio.
  canvas.width = 2048;
  canvas.height = 1024;
  ctx.font = `${type.fontWeight} 640px ${type.fontFamily}`;
  ctx.letterSpacing = '-48px'; // Existing -.075em kerning stays unchanged.
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  ctx.fillText('FLUX', 128, 768);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let left = canvas.width, right = -1, top = canvas.height, bottom = -1;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (!pixels[(y * canvas.width + x) * 4 + 3]) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < left) return null;
  const width = right - left + 1, height = bottom - top + 1;
  const ink = document.createElement('canvas');
  ink.width = width; ink.height = height;
  ink.getContext('2d').drawImage(canvas, left, top, width, height, 0, 0, width, height);
  const mask = { url: ink.toDataURL(), ratio: height / width };
  flipCoverWordMasks.set(key, mask);
  return mask;
}
function fitFlipCoverMasthead(masthead) {
  const width = masthead?.parentElement.clientWidth;
  if (!width) return;
  const mask = flipCoverWordMask(masthead);
  if (mask) {
    // Crop to visible ink, so the visible word has equal left/right gutters.
    masthead.style.height = `${width * mask.ratio}px`;
    masthead.style.setProperty('--cover-word-mask', `url("${mask.url}")`);
    masthead.classList.add('is-frosted');
    return;
  }
  // Older browsers keep the original readable type instead of losing the masthead.
  masthead.style.fontSize = '100px';
  const range = document.createRange();
  range.selectNodeContents(masthead);
  const naturalWidth = range.getBoundingClientRect().width;
  if (naturalWidth > 0) masthead.style.fontSize = `${100 * width / naturalWidth}px`;
}
// The cover must never be fitted with a temporary fallback font: the result
// would differ from the next fit after the real font finishes loading.
function ensureFlipCoverFont() {
  if (flipCoverFontState === 'ready' || flipCoverFontState === 'failed') return true;
  if (typeof document === 'undefined' || !document.fonts?.load) return true;
  if (flipCoverFontState === 'idle') {
    flipCoverFontState = 'loading';
    Promise.resolve().then(() => document.fonts.load('700 16px "Flux Cover"')).then(
      faces => { flipCoverFontState = faces.length ? 'ready' : 'failed'; },
      () => { flipCoverFontState = 'failed'; }
    ).then(() => {
      flipCoverFontFitPending = true;
      flushFlipCoverFontFit();
    });
  }
  return false;
}
function flushFlipCoverFontFit() {
  if (!flipCoverFontFitPending || S.layout !== 'flip' || flipGesture || flipAnimating || flipRewinding) return;
  flipCoverFontFitPending = false;
  const page = $('content')?.querySelector('.flip-page.is-current');
  if (!page?.querySelector('.flip-cover-title')) return;
  fitFlipFrontCover(page);
  // Prepared page faces must use the same fitted typography as the live page.
  flipPreparedPair = null;
  primeFlipOverlay();
}
function fitFlipFrontCover(page) {
  fitFlipCoverMasthead(page?.querySelector('.flip-cover-masthead'));
  const copy = page?.querySelector('.flip-cover-copy');
  const title = copy?.querySelector('.flip-cover-title');
  if (!title || !copy.clientHeight) return;
  if (!ensureFlipCoverFont()) { title.style.visibility = 'hidden'; return; }
  copy.classList.remove('trim-one', 'trim-all');
  let size = Math.min(144, copy.clientWidth * .43, copy.clientHeight * .48);
  const fits = () => {
    const children = [...copy.children].filter(el => getComputedStyle(el).display !== 'none');
    const height = children.reduce((sum, el) => sum + el.offsetHeight, 0);
    const gap = parseFloat(getComputedStyle(copy).rowGap) || 0;
    return height + Math.max(0, children.length - 1) * gap <= copy.clientHeight + 1;
  };
  title.style.fontSize = `${size}px`;
  // Keep the type readable, but use all four lines before accepting an ellipsis.
  // The clamp clips visual lines; scrollHeight still measures the full title.
  const minHeadlineSize = Math.min(size, Math.max(28, Math.min(38, copy.clientWidth * .11)));
  while (title.scrollHeight > title.clientHeight + 1 && size > minHeadlineSize) {
    size = Math.max(minHeadlineSize, size - 1);
    title.style.fontSize = `${size}px`;
  }
  // Fit the visible lines and supporting titles before reducing the type further.
  while (!fits() && size > 28) { size -= 1; title.style.fontSize = `${size}px`; }
  for (const trim of ['trim-one', 'trim-all']) {
    if (fits()) break;
    copy.classList.add(trim);
  }
  while (!fits() && size > 20) { size -= 1; title.style.fontSize = `${size}px`; }
  title.style.removeProperty('visibility');
}
function handleFlipResize() {
  if (S.layout !== 'flip') return;
  hideFlipOverlay();
  clearFlipGhosts();
  flipPreparedPair = null;
  flipGesture = null;
  flipAnimating = false;
  flipWheelDelta = 0;
  flipWheelGestureActive = false;
  requestAnimationFrame(() => setFlipPage(flipPageIndex));
  const textLayoutChanged = flipTextLayoutMode && flipTextLayoutMode !== flipTextPageSpec().mode;
  if (!textLayoutChanged) return;
  clearTimeout(flipResizeTimer);
  flipResizeTimer = setTimeout(() => {
    renderArticles();
  }, 100);
}
function setupFlipView() {
  const content = $('content');
  if (!content || !content.classList.contains('flip-view')) return;
  flipOverlayKey = '';
  flipPrimeToken++;
  hideFlipOverlay();
  clearFlipGhosts();
  flipPreparedPair = null;
  flipGesture = null;
  flipAnimating = false;
  const pages = [...content.querySelectorAll('.flip-page')];
  if (pages.length) {
    flipPageIndex = Math.max(0, Math.min(pages.length - 1, flipPageIndex));
    setFlipPage(flipPageIndex);
    requestAnimationFrame(primeFlipOverlay);
  }
  if (!content._flipViewBound) {
    content._flipViewBound = true;
    content.addEventListener('touchstart', handleFlipTouchStart, { passive: true });
    content.addEventListener('touchmove', handleFlipTouchMove, { passive: false });
    content.addEventListener('touchend', handleFlipTouchEnd, { passive: true });
    content.addEventListener('touchcancel', handleFlipTouchCancel, { passive: true });
    content.addEventListener('wheel', handleFlipWheel, { passive: false });
    window.addEventListener('resize', handleFlipResize, { passive: true });
  }
}
async function openArticle(id) {
  const a = articleMap[id];
  if (!a) return;
  if (articleSpeech.articleId && articleSpeech.articleId !== id) stopArticleSpeech();
  pendingArticleScrollTop = history.state?.flux === 'article' && history.state.articleId === id
    ? articleScrollTopFor(id)
    : 0;
  if (S.activeSpecialView === 'readLater') markReadLaterRead(id);
  saveReturnScroll();
  if (canExtractArticle(a)) {
    const cached = getRecentMapValue(extractedArticleCache, articleRequestKey(a.url));
    if (cached) {
      renderArticleView({ ...a, ...cached, url: a.url, author: cached.author || a.author, date: cached.date ? new Date(cached.date) : a.date });
      return;
    }
    if (S.readerMode !== 'modal') renderArticleLoading(a);
    let extracted = null;
    let extractionError = null;
    try {
      extracted = await fetchExtractedArticle(a);
    } catch (err) {
      extractionError = err;
    }
    if (extracted && hasReadableRssContent(extracted)) {
      renderArticleView({ ...a, ...extracted, url: a.url, author: extracted.author || a.author, date: extracted.date ? new Date(extracted.date) : a.date });
      return;
    }
    if (!hasReadableRssContent(a)) {
      openOriginalArticle(a.url, extractionError);
      return;
    }
    renderArticleView(a);
    if (extractionError) logArticleFallback(extractionError);
    return;
  }
  if (!hasReadableRssContent(a)) {
    openOriginalArticle(a.url);
    return;
  }
  renderArticleView(a);
}
async function openArticleUrl(url) {
  let articleUrl;
  try {
    articleUrl = new URL(url);
  } catch(e) {
    return;
  }
  if (!/^https?:$/.test(articleUrl.protocol)) return;

  const normalized = articleUrl.href.replace(/\/+$/, '');
  const existing = S.articles.find(a => (a.url || '').replace(/\/+$/, '') === normalized);
  const fallback = existing || {
    id: articleUrl.href,
    url: articleUrl.href,
    feedUrl: 'https://telex.hu/rss',
    feedName: articleUrl.hostname.replace(/^www\./, '') === 'telex.hu' ? 'Telex' : '',
    title: 'Cikk betöltése...',
    desc: '',
    content: '',
    image: '',
    date: new Date()
  };
  if (articleSpeech.articleId && articleSpeech.articleId !== aid(fallback)) stopArticleSpeech();
  pendingArticleScrollTop = history.state?.flux === 'article' && history.state.articleId === aid(fallback)
    ? articleScrollTopFor(aid(fallback))
    : 0;
  if (!canExtractArticle(fallback)) {
    if (hasReadableRssContent(fallback)) {
      renderArticleView(fallback);
      return;
    }
    openOriginalArticle(articleUrl.href);
    return;
  }
  renderArticleLoading(fallback);
  let extracted = null;
  let extractionError = null;
  try {
    extracted = await fetchExtractedArticle(fallback);
  } catch (err) {
    extractionError = err;
  }
  if (extracted && hasReadableRssContent(extracted)) {
    renderArticleView({ ...fallback, ...extracted, url: fallback.url, author: extracted.author || fallback.author, date: extracted.date ? new Date(extracted.date) : fallback.date });
    return;
  }
  if (hasReadableRssContent(fallback)) {
    renderArticleView(fallback);
    if (extractionError) logArticleFallback(extractionError);
    return;
  }
  openOriginalArticle(articleUrl.href, extractionError);
}
function openUrlParam() {
  try {
    return new URLSearchParams(location.search).get('open') || '';
  } catch(e) {
    return '';
  }
}
function toggleReader(id) {
  openArticle(id);
}
function hasReadableRssContent(a) {
  const text = stripHtml(a.content || a.desc || '');
  return text.trim().length > 240;
}
function canExtractArticle(a) {
  if (location.protocol === 'file:') return false;
  try {
    return ARTICLE_HOSTS.has(new URL(a.url).hostname);
  } catch(e) { return false; }
}
async function fetchExtractedArticle(a) {
  const key = articleRequestKey(a.url);
  const cached = getRecentMapValue(extractedArticleCache, key);
  if (cached) return cached;
  const cachedFailure = getArticleExtractionFailure(key);
  if (cachedFailure) throw articleRequestError(cachedFailure.code, cachedFailure);
  if (extractingArticlePromises.has(key)) return extractingArticlePromises.get(key);
  if (extractingArticlePromises.size >= ARTICLE_REQUEST_MAX_IN_FLIGHT) {
    throw articleRequestError('client_busy');
  }
  const promise = Promise.resolve()
    .then(() => fetchT(ARTICLE_API + encodeURIComponent(a.url), { cache: 'no-store' }, 18000))
    .then(async response => {
      const raw = await response.text();
      const body = parseArticleResponseJson(raw);
      if (!response.ok) throw articleRequestErrorFromResponse(response, body);
      if (body && typeof body === 'object' && !Array.isArray(body) && !body.content && (body.code || body.error)) {
        throw articleRequestErrorFromResponse(response, body);
      }
      if (articleLooksLikeChallenge(raw, body, response)) throw articleRequestError('challenge_detected');
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.content !== 'string') {
        throw articleRequestError('invalid_content');
      }
      if (articlePlainText(body.content).length <= 240) {
        throw articleRequestError('invalid_content');
      }
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const article = {
        source: typeof body.source === 'string' ? body.source : '',
        url: a.url,
        title: title || a.title || '',
        desc: typeof body.desc === 'string' ? body.desc : '',
        image: typeof body.image === 'string' ? body.image : '',
        date: typeof body.date === 'string' ? body.date : '',
        author: typeof body.author === 'string' ? body.author : '',
        content: body.content
      };
      setCappedMapValue(extractedArticleCache, key, article, ARTICLE_CACHE_MAX_ENTRIES);
      return article;
    })
    .catch(err => {
      const typed = err?.name === 'ArticleRequestError'
        ? err
        : articleRequestError(err?.name === 'AbortError' || err?.code === 'ABORT_ERR' ? 'client_timeout' : 'network_error');
      cacheArticleExtractionFailure(key, typed);
      throw typed;
    })
    .finally(() => {
      if (extractingArticlePromises.get(key) === promise) extractingArticlePromises.delete(key);
    });
  extractingArticlePromises.set(key, promise);
  return promise;
}
function articleRequestKey(rawUrl) {
  try {
    const url = new URL(rawUrl);
    url.hash = '';
    const host = url.hostname.toLowerCase();
    if (host === 'telex.hu' || host === 'www.telex.hu') {
      url.hostname = 'telex.hu';
      const trackingKey = key => /^utm_/i.test(key) || /^(fbclid|gclid|dclid|mc_cid|mc_eid|yclid|_ga|_gl)$/i.test(key);
      for (const key of [...new Set(url.searchParams.keys())]) {
        if (trackingKey(key)) url.searchParams.delete(key);
      }
    }
    return url.href;
  } catch(e) {
    return String(rawUrl || '').split('#')[0];
  }
}
function getRecentMapValue(map, key) {
  if (!map.has(key)) return null;
  const value = map.get(key);
  map.delete(key);
  map.set(key, value);
  return value;
}
function setCappedMapValue(map, key, value, maxEntries) {
  map.delete(key);
  map.set(key, value);
  while (map.size > maxEntries) map.delete(map.keys().next().value);
}
function getArticleExtractionFailure(key) {
  const failure = getRecentMapValue(articleExtractionFailures, key);
  if (!failure) return null;
  if (failure.expiresAt <= Date.now()) {
    articleExtractionFailures.delete(key);
    return null;
  }
  return failure;
}
function parseArticleResponseJson(raw) {
  try { return JSON.parse(raw); } catch(e) { return null; }
}
function articleRequestError(code, details = {}) {
  const safeCode = /^[a-z0-9_.-]{1,80}$/i.test(String(code || '')) ? String(code) : 'article_error';
  const error = new Error(safeCode);
  error.name = 'ArticleRequestError';
  error.code = safeCode;
  const status = Number(details.upstreamStatus);
  error.upstreamStatus = Number.isInteger(status) && status >= 100 && status <= 599 ? status : null;
  error.retryAfter = details.retryAfter ?? null;
  error.requestId = typeof details.requestId === 'string' ? details.requestId.slice(0, 128) : null;
  return error;
}
function articleRequestErrorFromResponse(response, body) {
  const status = Number(body?.upstreamStatus ?? body?.status);
  const code = body?.code || body?.error || (response.status === 429 ? 'rate_limited' : response.status >= 500 ? 'upstream_error' : 'http_error');
  return articleRequestError(code, {
    upstreamStatus: Number.isInteger(status) && status >= 100 && status <= 599 ? status : null,
    retryAfter: body?.retryAfter ?? response.headers?.get?.('retry-after'),
    requestId: body?.requestId || response.headers?.get?.('x-request-id') || response.headers?.get?.('x-vercel-id')
  });
}
function articleRetryAfterMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value * 1000;
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw) * 1000;
  const timestamp = Date.parse(raw);
  return Number.isFinite(timestamp) ? timestamp - Date.now() : null;
}
function cacheArticleExtractionFailure(key, error) {
  const requestedTtl = articleRetryAfterMs(error.retryAfter);
  const ttl = Math.max(ARTICLE_NEGATIVE_CACHE_MIN_TTL, Math.min(
    ARTICLE_NEGATIVE_CACHE_MAX_TTL,
    requestedTtl ?? ARTICLE_NEGATIVE_CACHE_DEFAULT_TTL
  ));
  setCappedMapValue(articleExtractionFailures, key, {
    code: error.code,
    upstreamStatus: error.upstreamStatus,
    retryAfter: Math.ceil(ttl / 1000),
    requestId: error.requestId,
    expiresAt: Date.now() + ttl
  }, ARTICLE_NEGATIVE_CACHE_MAX_ENTRIES);
}
function articlePlainText(markup) {
  return String(markup || '')
    .replace(/<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, 16))))
    .replace(/\s+/g, ' ').trim();
}
function isArticleChallengeTitle(title) {
  const normalized = articlePlainText(title).toLowerCase().replace(/[.!…]+$/g, '').replace(/\s+/g, ' ').trim();
  return new Set([
    'just a moment',
    'attention required',
    'attention required | cloudflare',
    'attention required! | cloudflare',
    'access denied',
    'access denied | cloudflare',
    'checking your browser',
    'security check'
  ]).has(normalized);
}
function hasArticleChallengePrompt(value, markup = '') {
  const text = articlePlainText(value);
  return /checking your browser before accessing|verify (?:that )?you are human|verify you are not a robot|enable javascript(?: and cookies)? to continue|please enable javascript|complete the security check|security verification required|automated requests (?:are )?not allowed|if you are not redirected|please wait while.{0,60}(?:security|browser|verify)|your request has been blocked|you have been blocked|access to this website has been denied|you are unable to access|owner of this website has banned your access|performing browser integrity check/i.test(text)
    || /(?:cf-chl-|cf_chl_|cf-browser-verification|challenge-platform|challenge-form|cf-turnstile)/i.test(String(markup || ''));
}
function articleLooksLikeChallenge(raw, article, response) {
  if (article && typeof article === 'object' && !Array.isArray(article)) {
    const title = String(article.title || '');
    const prompt = [article.content, article.desc, article.message, article.error]
      .filter(value => typeof value === 'string').join(' ');
    if (isArticleChallengeTitle(title) && hasArticleChallengePrompt(prompt, article.content)) return true;
  }
  if (article) return false;
  const html = String(raw || '').slice(0, 12000);
  const contentType = response?.headers?.get?.('content-type') || '';
  const htmlResponse = /text\/html|application\/xhtml\+xml/i.test(contentType)
    || /^\s*(?:<!doctype\s+html|<html\b|<head\b|<title\b)/i.test(html);
  if (!htmlResponse) return false;
  const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html)?.[1] || '';
  return isArticleChallengeTitle(title) && hasArticleChallengePrompt(html, html);
}
function articleFailureDetails(error) {
  const status = Number(error?.upstreamStatus);
  return {
    code: String(error?.code || 'article_error').slice(0, 80),
    upstreamStatus: Number.isInteger(status) && status >= 100 && status <= 599 ? status : null,
    requestId: typeof error?.requestId === 'string' ? error.requestId.slice(0, 128) : null
  };
}
function logArticleFallback(error) {
  const details = articleFailureDetails(error);
  console.warn('[Flux Reader] Article extraction failed', details);
}
function setupContentInteractions() {
  const content = $('content');
  if (!content || content._fluxContentInteractionsBound) return;
  content._fluxContentInteractionsBound = true;
  const activeTopicPhotoIndex = track => {
    const origin = track.firstElementChild?.offsetLeft || 0;
    return Array.from(track.children).reduce((best, item, index) =>
      Math.abs(item.offsetLeft - origin - track.scrollLeft) < best.distance
        ? { index, distance: Math.abs(item.offsetLeft - origin - track.scrollLeft) }
        : best, { index: 0, distance: Infinity }).index;
  };
  const scrollToTopicPhoto = (track, index) => {
    const item = track.children[index];
    if (!item) return;
    track.scrollTo({ left: track.scrollLeft + item.getBoundingClientRect().left - track.getBoundingClientRect().left, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  content.addEventListener('scroll', ev => {
    const track = ev.target;
    if (!track.classList?.contains('ix-topic-photo-track')) return;
    const dots = track.closest('.ix-topic-photo-area')?.querySelectorAll('.ix-topic-photo-dot');
    if (!dots?.length || !track.clientWidth) return;
    const active = activeTopicPhotoIndex(track);
    if (track.dataset.activeTopicIndex === String(active)) return;
    track.dataset.activeTopicIndex = String(active);
    dots.forEach((dot, index) => {
      dot.classList.toggle('is-active', index === active);
    });
    dots[0].parentElement.setAttribute('aria-label', `Következő kiemelt cikk, jelenleg ${active + 1} / ${dots.length}`);
  }, true);
  content.addEventListener('click', ev => {
    const dot = ev.target.closest('[data-topic-next]');
    if (dot && content.contains(dot)) {
      const track = dot.closest('.ix-topic-photo-area')?.querySelector('.ix-topic-photo-track');
      if (track) scrollToTopicPhoto(track, (activeTopicPhotoIndex(track) + 1) % track.children.length);
      return;
    }
    const video = ev.target.closest('[data-video-id]');
    if (video && content.contains(video)) return openYtVideo(video.dataset.videoId);
    const item = ev.target.closest('[data-id]');
    if (item?.classList.contains('ix-topic-photo-item')) {
      const track = item.closest('.ix-topic-photo-track');
      if (track) {
        const index = Array.prototype.indexOf.call(track.children, item);
        if (index !== activeTopicPhotoIndex(track)) {
          scrollToTopicPhoto(track, index);
          return;
        }
      }
    }
    if (item && content.contains(item)) openArticle(item.dataset.id);
  });
  content.addEventListener('focusin', ev => {
    const item = ev.target.closest('.ix-topic-link[data-id]');
    const ticker = item?.closest('.ix-topic-ticker');
    if (!ticker || item.getAttribute('aria-hidden') === 'true') return;
    requestAnimationFrame(() => {
      if (!ticker.contains(document.activeElement)) return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        item.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
        return;
      }
      const view = ticker.getBoundingClientRect();
      const rect = item.getBoundingClientRect();
      const inset = 10;
      const shift = rect.left < view.left + inset
        ? view.left + inset - rect.left
        : rect.right > view.right - inset ? view.right - inset - rect.right : 0;
      if (!shift) return;
      const state = magazineTickerStates.get(ticker);
      if (!state) return;
      state.position -= shift;
      paintMagazineTicker(state);
    });
  });
}
function renderArticleLoading(a) {
  const restoreTop = pendingArticleScrollTop;
  renderArticleShell(articleViewHtml(a, { body: '<div class="article-content"><p>Cikk betöltése...</p></div>', speech: false }), aid(a));
  pendingArticleScrollTop = restoreTop;
}
function renderArticleView(a) {
  articleMap[aid(a)] = a;
  const articleContent = sanitizeArticleHtml(a.content || a.desc || '');
  const hasEmbeddedVideo = articleContent.includes('class="article-video"');
  renderArticleShell(articleViewHtml(a, {
    hero: !hasEmbeddedVideo,
    body: `<div class="article-content">${articleContent}</div>
      <a class="reader-ext" href="${e(a.url)}" target="_self" rel="noopener">Eredeti cikk megnyitása</a>
      ${articleMoreHtml(a)}`
  }), aid(a));
}
function articleViewHtml(a, opts = {}) {
  const saved = isReadLaterArticle(a);
  const hasHero = Boolean(a.image) && opts.hero !== false;
  const title = `<h1 class="article-title">${e(a.title)}</h1>`;
  const meta = `<div class="article-meta">${Renderer._metaHtml(a, 'article-source', { full: true })}</div>`;
  const back = '<button class="article-back" type="button">← Vissza</button>';
  return `<article class="article-view${hasHero ? ' article-view-with-hero' : ''}" data-article-id="${e(aid(a))}">
    ${hasHero ? `<div class="article-back-float">${back}</div><header class="article-hero">
      <img class="article-hero-img" src="${e(a.image)}" alt="" onerror="this.parentNode.classList.add('article-hero-unavailable');this.remove()">
      <div class="article-hero-caption">${title}${meta}</div>
    </header>` : back + title + meta}
    <div class="article-action-row">
      ${opts.speech === false ? '' : `<button class="article-read-btn" type="button" data-read-id="${aid(a)}" title="Felolvasás George hangjával" aria-label="Cikk felolvasása George hangjával" aria-pressed="false">${speechIcon('play')}<span class="article-read-label">Felolvasás</span></button>`}
      <button class="article-save-btn${saved ? ' saved' : ''}" type="button" data-save-id="${aid(a)}" title="${saved ? 'Mentve' : 'Mentés későbbre'}" aria-label="${saved ? 'Mentve' : 'Mentés későbbre'}" aria-pressed="${saved ? 'true' : 'false'}">${bookmarkIcon(saved, 18)}</button>
      <button class="article-share-btn" type="button" data-share-id="${aid(a)}" title="Megosztás" aria-label="Megosztás">${shareIcon(18)}</button>
    </div>
    ${opts.body || ''}
  </article>`;
}
function articleMoreHtml(a) {
  if (!S.showArticleMore) return '';
  const items = nextArticles(a, clampInt(S.articleMoreColumns, 1, 4, 3) * clampInt(S.articleMoreRows, 1, 4, 1));
  if (!items.length) return '';
  const cols = clampInt(S.articleMoreColumns, 1, 4, 3);
  return `<section class="article-more" style="--article-more-cols:${cols};--article-more-mobile-cols:${Math.min(cols, 2)}">
    <h2 class="article-more-title">Továbbiak</h2>
    <div class="article-more-grid">${items.map(item => `
      <div class="article-more-card" data-id="${aid(item)}">
        ${Renderer._rawImg(item, 'article-more-img', 'article-more-noimg')}
        <div class="article-more-card-title">${e(item.title)}</div>
      </div>`).join('')}</div>
  </section>`;
}
function nextArticles(a, limit) {
  const ids = currentArticleIds.length ? currentArticleIds : S.articles.map(aid);
  const current = aid(a);
  const targetWords = articleKeywords(a);
  const targetCategories = new Set(Array.isArray(a.categories) ? a.categories : []);
  return ids
    .map((id, i) => ({ article: articleMap[id], order: i }))
    .filter(item => item.article && idOfArticle(item.article) !== current)
    .map(item => ({ ...item, score: relatedArticleScore(a, item.article, targetWords, targetCategories, item.order) }))
    .sort((a, b) => b.score - a.score)
    .map(item => item.article)
    .slice(0, limit);
}
function idOfArticle(a) {
  return aid(a);
}
function articleKeywords(a) {
  const stop = new Set('a az és hogy vagy de meg nem mint van volt lesz egy ezt azt akkor csak már még után alatt felett ahol amikor illetve mert'.split(' '));
  return new Set(normalizeText(`${a.title || ''} ${a.desc || ''}`)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(w => w.length > 3 && !stop.has(w))
    .slice(0, 28));
}
function relatedArticleScore(base, candidate, baseWords, baseCategories, order) {
  let score = Math.max(0, 20 - order * .1);
  if (candidate.feedUrl && candidate.feedUrl === base.feedUrl) score += 40;
  const candidateCategories = Array.isArray(candidate.categories) ? candidate.categories : [];
  candidateCategories.forEach(c => { if (baseCategories.has(c)) score += 30; });
  articleKeywords(candidate).forEach(w => { if (baseWords.has(w)) score += 7; });
  const deltaHours = Math.abs((new Date(candidate.date) - new Date(base.date)) / 36e5);
  if (Number.isFinite(deltaHours)) score += Math.max(0, 14 - deltaHours / 6);
  return score;
}
function setupArticleHeroBack(scroll) {
  if (scroll._heroBackScroll) {
    scroll.removeEventListener('scroll', scroll._heroBackScroll);
    scroll.removeEventListener('load', scroll._heroBackScroll, true);
    scroll.removeEventListener('error', scroll._heroBackScroll, true);
    scroll.removeEventListener('transitionend', scroll._heroBackScroll, true);
  }
  const back = scroll.querySelector('.article-back');
  if (!back) return;
  let frame = 0;
  let generation = 0;
  let white = null;
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const sample = async () => {
    const token = ++generation;
    if (!ctx || !back.isConnected) return;
    const button = back.getBoundingClientRect();
    if (!button.width) return;
    const x = button.left + button.width / 2;
    const y = button.top + button.height / 2;
    const hits = document.elementsFromPoint(x, y);
    // WebKit may list a parent twice for its pseudo-element. Keep its background behind its children.
    const layers = hits.filter((el, index) => hits.lastIndexOf(el) === index &&
      !el.closest('.article-back-float, .article-back') && !back.contains(el));
    const photo = layers.find(el => el.matches('.article-hero-img, .article-content img') && el.complete && el.naturalWidth);
    const source = photo && (photo.currentSrc || photo.src);
    const image = source ? await flipContrastImage(source) : null;
    if (token !== generation || !back.isConnected) return;
    ctx.clearRect(0, 0, 64, 24);
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#fff';
    ctx.fillRect(0, 0, 64, 24);
    // Compose solid surfaces behind the glass, from the page up to the article.
    for (const layer of layers.slice().reverse()) {
      const color = getComputedStyle(layer).backgroundColor;
      if (color && color !== 'rgba(0, 0, 0, 0)') {
        ctx.fillStyle = color; ctx.fillRect(0, 0, 64, 24);
      }
      if (layer === photo && image) {
        const r = photo.getBoundingClientRect();
        const fit = getComputedStyle(photo).objectFit;
        const scale = (fit === 'contain' ? Math.min : Math.max)(r.width / image.naturalWidth, r.height / image.naturalHeight);
        const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
        const left = r.left + (r.width - w) / 2, top = r.top + (r.height - h) / 2;
        ctx.drawImage(image, (left - button.left) / button.width * 64,
          (top - button.top) / button.height * 24, w / button.width * 64, h / button.height * 24);
        const hero = photo.closest('.article-hero');
        if (hero) {
          const hr = hero.getBoundingClientRect();
          const gradient = ctx.createLinearGradient(0, (hr.top - button.top) / button.height * 24,
            0, (hr.bottom - button.top) / button.height * 24);
          const dark = document.documentElement.dataset.theme === 'dark';
          const end = getComputedStyle(hero).getPropertyValue('--article-hero-end').trim() || getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
          for (const [stop, alpha] of [[.25,0],[.44,.12],[.72,.65],[1,dark ? 1 : .88]])
            gradient.addColorStop(stop, dark ? `color-mix(in srgb, ${end} ${alpha * 100}%, transparent)` : `rgba(0,0,0,${alpha})`);
          ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 24);
        }
      }
    }
    // Include the existing translucent button surface, without changing its style.
    ctx.fillStyle = getComputedStyle(back).backgroundColor;
    ctx.fillRect(0, 0, 64, 24);
    const pixels = ctx.getImageData(0, 0, 64, 24).data;
    let luminance = 0;
    const linear = value => { const c = value / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
    for (let i = 0; i < pixels.length; i += 4)
      luminance += .2126 * linear(pixels[i]) + .7152 * linear(pixels[i + 1]) + .0722 * linear(pixels[i + 2]);
    luminance /= 64 * 24;
    // Small hysteresis prevents flickering near the black/white contrast boundary.
    white = white === null ? luminance < .179 : white ? luminance < .21 : luminance < .15;
    back.style.setProperty('--article-back-ink', white ? '#f4f2ee' : '#111111');
  };
  const update = () => {
    generation++;
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; sample().catch(() => {}); });
  };
  scroll._heroBackScroll = update;
  scroll.addEventListener('scroll', update, { passive: true });
  scroll.addEventListener('load', update, true);
  scroll.addEventListener('error', update, true);
  scroll.addEventListener('transitionend', update, true);
  if (!setupArticleHeroBack.resizeBound) {
    const updateOpen = () => document.querySelectorAll('.article-page-layer.open .article-page-scroll, .article-modal-layer.open .article-scroll')
      .forEach(scroller => scroller._heroBackScroll?.());
    window.addEventListener('resize', updateOpen, { passive: true });
    new MutationObserver(updateOpen).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-preset', 'style'] });
    setupArticleHeroBack.resizeBound = true;
  }
  update();
}
function renderArticleShell(html, articleId = '') {
  const stateTop = history.state?.flux === 'article' && history.state.articleId === articleId
    ? articleScrollTopFor(articleId)
    : 0;
  const currentScroller = activeArticleMode === 'modal'
    ? $('articleModalLayer')?.querySelector('.article-scroll')
    : $('articlePageLayer')?.querySelector('.article-page-scroll');
  const currentView = currentScroller?.querySelector('.article-view');
  const currentTop = currentView?.dataset.articleId === articleId
    ? Math.max(0, currentScroller.scrollTop)
    : 0;
  const restoreTop = Math.max(pendingArticleScrollTop, stateTop, currentTop);
  document.documentElement.removeAttribute('data-open-article');
  if (S.readerMode === 'modal') {
    activeArticleMode = 'modal';
    const layer = ensureArticleModal();
    layer.classList.remove('article-swipe-dismissed');
    const scroll = layer.querySelector('.article-scroll');
    scroll.innerHTML = html;
    setScrollTopInstant(scroll, restoreTop);
    setupArticleHeroBack(scroll);
    pendingArticleScrollTop = 0;
    document.body.classList.add('article-modal-open');
    requestAnimationFrame(() => {
      if (!activeArticleMode) return;
      layer.classList.add('open');
      if (articleId && history.state?.flux !== 'article') pushArticleState(articleId);
    });
    return;
  }
  activeArticleMode = 'page';
  closeArticleModal();
  const layer = ensureArticlePageLayer();
  layer.innerHTML = `<div class="article-page-scroll">${html}</div>`;
  const scroll = layer.querySelector('.article-page-scroll');
  scroll.addEventListener('scroll', saveArticleHistoryScroll, { passive: true });
  setScrollTopInstant(scroll, restoreTop);
  setupArticleHeroBack(scroll);
  pendingArticleScrollTop = 0;
  requestAnimationFrame(() => {
    if (!activeArticleMode) return;
    layer.classList.add('open');
    if (articleId && history.state?.flux !== 'article') pushArticleState(articleId);
  });
}
function ensureArticleModal() {
  let layer = $('articleModalLayer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'articleModalLayer';
    layer.className = 'article-modal-layer';
    layer.innerHTML = '<div class="article-sheet"><div class="article-scroll"></div></div>';
    layer.querySelector('.article-scroll').addEventListener('scroll', saveArticleHistoryScroll, { passive: true });
    layer.addEventListener('click', ev => {
      if (ev.target === layer) closeArticleView();
      const item = ev.target.closest('[data-id]');
      if (item && layer.querySelector('.article-sheet').contains(item)) openArticle(item.dataset.id);
    });
    document.body.appendChild(layer);
  }
  return layer;
}
function closeArticleModal() {
  const layer = $('articleModalLayer');
  if (layer) {
    layer.classList.remove('open');
    layer.classList.remove('article-swipe-dismissed');
    const scroll = layer.querySelector('.article-scroll');
    if (scroll) scroll.scrollTop = 0;
  }
  document.body.classList.remove('article-modal-open');
}
function ensureArticlePageLayer() {
  let layer = $('articlePageLayer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'articlePageLayer';
    layer.className = 'article-page-layer';
    layer.addEventListener('click', ev => {
      const item = ev.target.closest('[data-id]');
      if (item && layer.contains(item)) openArticle(item.dataset.id);
    });
    document.body.appendChild(layer);
  }
  return layer;
}
function closeArticlePageLayer() {
  const layer = $('articlePageLayer');
  if (layer) {
    layer.classList.remove('open', 'article-swipe-surface', 'article-swipe-active', 'article-swipe-cancel', 'article-swipe-close', 'article-swipe-forward-open');
    layer.style.removeProperty('--article-swipe-x');
    layer.style.removeProperty('--article-swipe-shadow');
    const scroll = layer.querySelector('.article-page-scroll');
    if (scroll) scroll.scrollTop = 0;
  }
}
function closeArticleView(fromHistory = false) {
  if (!fromHistory && history.state?.flux === 'article') {
    saveArticleHistoryScroll();
    history.back();
    return;
  }
  finishArticleClose();
}
function finishArticleClose() {
  stopArticleSpeech();
  const mode = activeArticleMode;
  const closedScroller = mode === 'modal'
    ? $('articleModalLayer')?.querySelector('.article-scroll')
    : $('articlePageLayer')?.querySelector('.article-page-scroll');
  const closedArticleId = closedScroller?.querySelector('.article-view')?.dataset.articleId;
  if (closedArticleId && history.state?.flux !== 'article') {
    const scrollTop = Math.max(0, Number(closedScroller.scrollTop) || 0, articleScrollPositions.get(closedArticleId) || 0);
    lastClosedArticle = { id: closedArticleId, mode, scrollTop };
  }
  closeArticleModal();
  if (mode === 'page') closeArticlePageLayer();
  const swipeClasses = ['article-swipe-surface', 'article-swipe-active', 'article-swipe-cancel', 'article-swipe-close', 'article-swipe-forward-open'];
  [$('articleModalLayer')?.querySelector('.article-sheet'), $('articlePageLayer')].forEach(surface => {
    if (!surface) return;
    surface.classList.remove(...swipeClasses);
    surface.style.removeProperty('--article-swipe-x');
    surface.style.removeProperty('--article-swipe-shadow');
  });
  document.body.classList.remove('article-swipe-reveal', 'article-swipe-underlay-cancel', 'article-swipe-underlay-close');
  document.body.style.removeProperty('--article-underlay-x');
  $('articleModalLayer')?.classList.remove('article-swipe-underlay');
  activeArticleMode = null;
  resumeMagazineTickers();
  restoreReturnScroll(true);
  clearReturnScroll();
}
function pushArticleState(articleId = '') {
  const sameArticle = history.state?.flux === 'article' && history.state.articleId === articleId;
  const nextState = { flux: 'article', articleId };
  if (sameArticle) {
    nextState.articleScrollTop = articleScrollTopFor(articleId);
  }
  try {
    if (history.state?.flux === 'article') {
      history.replaceState(nextState, '', location.href);
      return;
    }
    history.pushState(nextState, '', location.href);
  } catch(e) {}
}
function $(id) { return document.getElementById(id); }
function saveReturnScroll() {
  try {
    const content = $('content');
    window._fluxReturnScrollTop = content ? content.scrollTop : 0;
  } catch(e) {}
}
// Keep this tab's exact feed snapshot when Reader falls back to another site.
const EXTERNAL_RETURN_KEY = 'flux_external_return_v1';
function openOriginalArticle(url, extractionError = null) {
  const snapshot = {
    url: location.href,
    articles: S.articles,
    layout: S.layout,
    activeUrl: S.activeUrl,
    activeCategory: S.activeCategory,
    activeSpecialView: S.activeSpecialView,
    scrollTop: window._fluxReturnScrollTop ?? $('content')?.scrollTop ?? 0,
    flipPageIndex,
    flipAnchor: currentFlipAnchor(),
    ytVideos,
    articleFallback: extractionError ? articleFailureDetails(extractionError) : null
  };
  try { sessionStorage.setItem(EXTERNAL_RETURN_KEY, JSON.stringify(snapshot)); } catch(e) {}
  // Loading Reader may have pushed a temporary history entry. Replace that
  // entry so Back returns to the feed, rather than retrying the failed article.
  if (history.state?.flux === 'article') location.replace(url);
  else location.assign(url);
}
function takeExternalReturn() {
  try {
    const raw = sessionStorage.getItem(EXTERNAL_RETURN_KEY);
    sessionStorage.removeItem(EXTERNAL_RETURN_KEY);
    if (!raw) return null;
    const snapshot = JSON.parse(raw);
    if (snapshot.url !== location.href || !Array.isArray(snapshot.articles)) return null;
    return snapshot;
  } catch(e) { return null; }
}
function restoreExternalReturn(snapshot, cachedPage = false) {
  if (cachedPage) {
    window._fluxReturnScrollTop = snapshot.scrollTop;
    finishArticleClose();
  } else {
    S.articles = snapshot.articles.map(a => ({ ...a, date: new Date(a.date ?? NaN) }));
    S.layout = snapshot.layout;
    S.activeUrl = snapshot.activeUrl;
    S.activeCategory = snapshot.activeCategory;
    S.activeSpecialView = snapshot.activeSpecialView;
    ytVideos = (snapshot.ytVideos || []).map(v => ({ ...v, date: new Date(v.date) }));
    ytVideos.forEach(v => { ytVideoMap[v.videoId] = v; });
    flipPageIndex = snapshot.flipPageIndex || 0;
    renderSidebar();
    updateLayoutBtns();
    renderArticles();
  }
  requestAnimationFrame(() => {
    if (S.layout === 'flip') restoreFlipAnchor(snapshot.flipAnchor);
    else setScrollTopInstant($('content'), snapshot.scrollTop || 0);
    if (snapshot.articleFallback) {
      console.warn('[Flux Reader] Article extraction failed', snapshot.articleFallback);
    }
  });
}
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  const snapshot = takeExternalReturn();
  if (snapshot) restoreExternalReturn(snapshot, true);
});
function articleScrollTopFor(articleId) {
  const stateTop = history.state?.flux === 'article' && history.state.articleId === articleId
    ? Math.max(0, Number(history.state.articleScrollTop) || 0)
    : 0;
  return Math.max(stateTop, articleScrollPositions.get(articleId) || 0);
}
function saveArticleHistoryScroll() {
  if (history.state?.flux !== 'article') return;
  const scroller = activeArticleMode === 'modal'
    ? $('articleModalLayer')?.querySelector('.article-scroll')
    : $('articlePageLayer')?.querySelector('.article-page-scroll');
  if (!scroller) return;
  try {
    const top = Math.max(0, scroller.scrollTop);
    articleScrollPositions.set(history.state.articleId, top);
    history.replaceState({ ...history.state, articleScrollTop: top }, '', location.href);
  } catch(e) {}
}
function restoreReturnScroll(immediate = false) {
  try {
    const top = window._fluxReturnScrollTop;
    if (typeof top !== 'number') return;
    window._fluxReturnScrollTop = null;
    const content = $('content');
    if (!content) return;
    if (immediate) {
      setScrollTopInstant(content, top || 0);
      return;
    }
    requestAnimationFrame(() => setScrollTopInstant(content, top || 0));
  } catch(e) {}
}
function clearReturnScroll() {
  window._fluxReturnScrollTop = null;
}
function setScrollTopInstant(el, top) {
  const prev = el.style.scrollBehavior;
  el.style.scrollBehavior = 'auto';
  el.scrollTop = top;
  requestAnimationFrame(() => { el.style.scrollBehavior = prev; });
}
function stripHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  return d.textContent || '';
}
function sanitizeArticleHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  d.querySelectorAll('script, style, iframe, object, embed, form, input, button').forEach(el => el.remove());
  normalizeArticleImageCaptions(d);
  d.querySelectorAll('.hint_box svg').forEach(svg => {
    svg.classList.add('article-hint-icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
  });
  d.querySelectorAll('*').forEach(el => {
    [...el.attributes].forEach(attr => {
      const name = attr.name.toLowerCase();
      const value = attr.value || '';
      if (name.startsWith('on') || name === 'style') el.removeAttribute(attr.name);
      if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(value)) el.removeAttribute(attr.name);
    });
  });
  d.querySelectorAll('[data-flux-youtube]').forEach(placeholder => {
    const videoId = placeholder.getAttribute('data-flux-youtube') || '';
    if (!/^[A-Za-z0-9_-]{6,15}$/.test(videoId)) {
      placeholder.remove();
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}`;
    iframe.title = 'Beágyazott YouTube-videó';
    iframe.loading = 'lazy';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    placeholder.className = 'article-video';
    placeholder.removeAttribute('data-flux-youtube');
    placeholder.replaceChildren(iframe);
  });
  return d.innerHTML;
}
function normalizeArticleImageCaptions(root) {
  root.querySelectorAll('figcaption, .article-image-meta, .wp-caption-text, .caption, .image-caption, .photo-caption, .figure-caption').forEach(el => {
    el.classList.add('article-image-meta');
  });
  root.querySelectorAll('img').forEach(img => {
    const block = img.closest('figure') || img;
    const next = block.nextElementSibling;
    if (next && next.matches('p, div') && isImageCreditText(next.textContent)) {
      next.classList.add('article-image-meta');
    }
  });
}
function isImageCreditText(text) {
  const value = normalizeText(text);
  return value.length > 0 && value.length <= 180 && /(^|\b)(fotó|foto|photo|kép|képek|forrás|source|mti|getty|reuters|afp|ap|epa|facebook|instagram|youtube|linkedin)(\b|:)/i.test(value);
}
function aid(a) {
  const src = a.id || a.url || a.title || '';
  let h = 0;
  for (let i = 0; i < src.length; i++) { h = Math.imul(31, h) + src.charCodeAt(i) | 0; }
  return 'a' + Math.abs(h).toString(36);
}
function e(s) {
  if (!s) return '';
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function decodeEntities(text) {
  if (!text) return '';
  const d = document.createElement('textarea');
  d.innerHTML = text;
  return d.value;
}
function normalizeText(text) {
  return decodeEntities(String(text || '')).replace(/\s+/g, ' ').trim();
}
function bookmarkIcon(filled = false, size = 15) {
  return filled
    ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>`
    : `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>`;
}
function shareIcon(size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3"/><path d="m7 8 5-5 5 5"/><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/></svg>`;
}
function speechIcon(state = 'play', size = 18) {
  if (state === 'pause') {
    return `<svg class="article-read-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z"/></svg>`;
  }
  if (state === 'loading') {
    return `<svg class="article-read-icon article-read-spinner" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12a8 8 0 1 1-5.5-7.6"/></svg>`;
  }
  return `<svg class="article-read-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>`;
}
function freshArticleSpeech() {
  return { articleId: '', chunks: [], index: 0, audio: null, objectUrl: '', loading: false, prefetchedIndex: -1, controllers: new Map(), pending: new Map() };
}
function articleSpeechText(articleId) {
  const article = document.querySelector(`.article-view[data-article-id="${CSS.escape(articleId)}"]`);
  if (!article) return '';
  const title = normalizeText(article.querySelector('.article-title')?.textContent || '');
  const content = article.querySelector('.article-content')?.cloneNode(true);
  content?.querySelectorAll('figcaption, .article-image-meta, .hint_box, script, style').forEach(el => el.remove());
  const blockSelector = 'p, h2, h3, h4, h5, h6, li, blockquote';
  const blocks = content
    ? [...content.querySelectorAll(blockSelector)]
        .filter(el => ![...el.children].some(child => child.matches(blockSelector)))
        .map(el => normalizeText(el.textContent || ''))
        .filter(Boolean)
    : [];
  if (!blocks.length && content?.textContent) blocks.push(normalizeText(content.textContent));
  return [title, ...blocks].filter(Boolean).map(finishSpeechBlock).join('\n\n');
}
function finishSpeechBlock(text) {
  const clean = normalizeText(text);
  return /[.!?…][”’"')\]]*$/.test(clean) ? clean : `${clean}.`;
}
function splitSpeechText(text, maxLength = TTS_CHUNK_MAX) {
  return String(text || '').split(/\n{2,}/).map(normalizeText).filter(Boolean).flatMap(paragraph => {
    let sentences;
    try {
      sentences = [...new Intl.Segmenter('hu', { granularity: 'sentence' }).segment(paragraph)].map(item => item.segment.trim());
    } catch(e) {
      sentences = paragraph.match(/[^.!?]+(?:[.!?]+|$)/g)?.map(s => s.trim()) || [paragraph];
    }
    const pieces = [];
    sentences.filter(Boolean).forEach(sentence => {
      if (sentence.length <= maxLength) return pieces.push(sentence);
      let piece = '';
      sentence.split(/\s+/).forEach(word => {
        const next = piece ? `${piece} ${word}` : word;
        if (next.length <= maxLength) piece = next;
        else {
          if (piece) pieces.push(piece);
          piece = word;
        }
      });
      if (piece) pieces.push(piece);
    });
    return pieces.reduce((chunks, sentence) => {
      const previous = chunks.at(-1);
      if (previous && `${previous} ${sentence}`.length <= maxLength) chunks[chunks.length - 1] = `${previous} ${sentence}`;
      else chunks.push(sentence);
      return chunks;
    }, []);
  });
}
async function speechCacheKey(text) {
  const data = new TextEncoder().encode(`george|eleven_flash_v2_5|hu|${text}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
async function loadSpeechChunk(text, signal) {
  const key = await speechCacheKey(text);
  const request = new Request(`/__flux_tts_cache/${key}.mp3`);
  let cache = null;
  try {
    cache = 'caches' in window ? await caches.open(TTS_CACHE_NAME) : null;
    const hit = cache ? await cache.match(request) : null;
    if (hit) return hit.blob();
  } catch(e) {}
  const response = await fetch(TTS_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
    signal
  });
  if (!response.ok) throw new Error('tts_failed');
  try { if (cache) await cache.put(request, response.clone()); } catch(e) {}
  return response.blob();
}
function speechChunk(index) {
  if (index < 0 || index >= articleSpeech.chunks.length) return null;
  if (!articleSpeech.pending.has(index)) {
    const controller = new AbortController();
    articleSpeech.controllers.set(index, controller);
    const pending = loadSpeechChunk(articleSpeech.chunks[index], controller.signal).catch(err => {
      articleSpeech.pending.delete(index);
      articleSpeech.controllers.delete(index);
      throw err;
    });
    articleSpeech.pending.set(index, pending);
  }
  return articleSpeech.pending.get(index);
}
function setArticleSpeechUi(state, label) {
  if (!articleSpeech.articleId) return;
  document.querySelectorAll(`.article-read-btn[data-read-id="${CSS.escape(articleSpeech.articleId)}"]`).forEach(btn => {
    btn.dataset.state = state;
    btn.setAttribute('aria-pressed', state === 'playing' ? 'true' : 'false');
    btn.innerHTML = `${speechIcon(state === 'playing' ? 'pause' : state === 'loading' ? 'loading' : 'play')}<span class="article-read-label">${e(label)}</span>`;
  });
}
const MEDIA_SESSION_ACTIONS = ['play', 'pause', 'seekbackward', 'seekforward', 'seekto', 'stop'];
function setArticleMediaSession(articleId) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata !== 'function') return;
  const article = articleMap[articleId] || {};
  const articleNode = document.querySelector(`.article-view[data-article-id="${CSS.escape(articleId)}"]`);
  const title = normalizeText(article.title || articleNode?.querySelector('.article-title')?.textContent || 'Cikk');
  const source = normalizeText(article.feedName || Renderer._feedName(article.feedUrl) || 'Flux');
  let artwork = new URL('/icons/pwa-512.png', location.href).href;
  try {
    if (article.image) artwork = new URL(article.image, location.href).href;
  } catch(e) {}
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: source,
      album: 'Flux',
      artwork: [{ src: artwork }]
    });
  } catch(e) {}
  const handlers = {
    play: () => {
      const audio = articleSpeech.audio;
      if (articleSpeech.loading) return;
      if (audio?.src && !audio.ended) audio.play().catch(() => {});
      else playArticleSpeechChunk(articleSpeech.index || 0);
    },
    pause: () => articleSpeech.audio?.pause(),
    seekbackward: details => seekArticleSpeech(-(details.seekOffset || 10)),
    seekforward: details => seekArticleSpeech(details.seekOffset || 10),
    seekto: details => seekArticleSpeechTo(details.seekTime),
    stop: () => stopArticleSpeech()
  };
  MEDIA_SESSION_ACTIONS.forEach(action => {
    try { navigator.mediaSession.setActionHandler(action, handlers[action]); } catch(e) {}
  });
  setArticleMediaPlaybackState('paused');
}
function setArticleMediaPlaybackState(state) {
  if (!('mediaSession' in navigator)) return;
  try { navigator.mediaSession.playbackState = state; } catch(e) {}
}
function seekArticleSpeech(offset) {
  const audio = articleSpeech.audio;
  if (!audio || !Number.isFinite(audio.duration)) return;
  audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + offset));
}
function seekArticleSpeechTo(time) {
  const audio = articleSpeech.audio;
  if (!audio || !Number.isFinite(audio.duration) || !Number.isFinite(time)) return;
  audio.currentTime = Math.max(0, Math.min(audio.duration, time));
}
function clearArticleMediaSession() {
  if (!('mediaSession' in navigator)) return;
  MEDIA_SESSION_ACTIONS.forEach(action => {
    try { navigator.mediaSession.setActionHandler(action, null); } catch(e) {}
  });
  try { navigator.mediaSession.metadata = null; } catch(e) {}
  setArticleMediaPlaybackState('none');
}
function createArticleSpeechAudio() {
  const audio = new Audio();
  audio.playbackRate = TTS_PLAYBACK_RATE;
  audio.preservesPitch = true;
  if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
  audio.addEventListener('playing', () => {
    if (articleSpeech.audio !== audio) return;
    setArticleSpeechUi('playing', 'Szünet');
    setArticleMediaPlaybackState('playing');
  });
  audio.addEventListener('pause', () => {
    if (articleSpeech.audio !== audio || audio.ended) return;
    setArticleSpeechUi('paused', 'Folytatás');
    setArticleMediaPlaybackState('paused');
  });
  audio.addEventListener('timeupdate', () => {
    if (articleSpeech.audio !== audio || !audio.duration || audio.currentTime / audio.duration < .65) return;
    const index = articleSpeech.index;
    if (articleSpeech.prefetchedIndex === index) return;
    articleSpeech.prefetchedIndex = index;
    speechChunk(index + 1)?.catch(() => {});
  });
  audio.addEventListener('ended', () => {
    if (articleSpeech.audio === audio) playArticleSpeechChunk(articleSpeech.index + 1);
  });
  audio.addEventListener('error', () => {
    if (articleSpeech.audio !== audio) return;
    articleSpeech.loading = false;
    setArticleSpeechUi('idle', 'Felolvasás');
    setArticleMediaPlaybackState('none');
    toast('A felolvasás megszakadt.');
  });
  return audio;
}
async function playArticleSpeechChunk(index) {
  if (articleSpeech.loading && articleSpeech.index === index) return;
  if (index >= articleSpeech.chunks.length) {
    setArticleSpeechUi('idle', 'Újra');
    articleSpeech.index = 0;
    setArticleMediaPlaybackState('none');
    return;
  }
  articleSpeech.index = index;
  articleSpeech.loading = true;
  setArticleSpeechUi('loading', 'Betöltés');
  try {
    const articleId = articleSpeech.articleId;
    const blob = await speechChunk(index);
    if (!articleId || articleSpeech.articleId !== articleId || articleSpeech.index !== index) return;
    if (articleSpeech.objectUrl) URL.revokeObjectURL(articleSpeech.objectUrl);
    articleSpeech.objectUrl = URL.createObjectURL(blob);
    const audio = articleSpeech.audio;
    if (!audio) return;
    audio.src = articleSpeech.objectUrl;
    audio.playbackRate = TTS_PLAYBACK_RATE;
    audio.load();
    articleSpeech.loading = false;
    await audio.play();
  } catch(e) {
    if (e?.name === 'AbortError') return;
    articleSpeech.loading = false;
    setArticleSpeechUi('idle', 'Felolvasás');
    setArticleMediaPlaybackState('none');
    toast('A felolvasás most nem érhető el.');
  }
}
function toggleArticleSpeech(articleId) {
  if (articleSpeech.articleId === articleId && articleSpeech.audio && !articleSpeech.audio.ended) {
    if (articleSpeech.audio.paused) articleSpeech.audio.play().catch(() => {});
    else articleSpeech.audio.pause();
    return;
  }
  stopArticleSpeech();
  const chunks = splitSpeechText(articleSpeechText(articleId));
  if (!chunks.length) return toast('Nincs felolvasható szöveg.');
  articleSpeech = { ...freshArticleSpeech(), articleId, chunks };
  articleSpeech.audio = createArticleSpeechAudio();
  setArticleMediaSession(articleId);
  playArticleSpeechChunk(0);
}
function stopArticleSpeech() {
  if (articleSpeech.articleId) setArticleSpeechUi('idle', 'Felolvasás');
  articleSpeech.controllers.forEach(controller => controller.abort());
  const audio = articleSpeech.audio;
  audio?.pause();
  if (audio) {
    audio.removeAttribute('src');
    audio.load();
  }
  if (articleSpeech.objectUrl) URL.revokeObjectURL(articleSpeech.objectUrl);
  articleSpeech = freshArticleSpeech();
  clearArticleMediaSession();
}
async function shareArticle(a) {
  if (!a || !S.showShare) return;
  const sharedUrl = new URL('/share', location.origin);
  sharedUrl.searchParams.set('preview', '4');
  sharedUrl.searchParams.set('url', a.url || location.href);
  sharedUrl.searchParams.set('title', normalizeText(a.title || document.title).slice(0, 280));
  if (a.desc) sharedUrl.searchParams.set('description', normalizeText(a.desc).slice(0, 500));
  if (a.image && a.image.length <= 2048) sharedUrl.searchParams.set('image', a.image);
  const url = sharedUrl.href;
  const data = { title: a.title || document.title, url };
  if (window.isSecureContext && typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
    try {
      const result = navigator.share(data);
      if (!result || typeof result.then !== 'function') throw new Error('share-unavailable');
      await result;
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
    else {
      const input = document.createElement('textarea');
      input.value = url;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    toast(window.isSecureContext ? 'Link másolva.' : 'Link másolva – a natív megosztás HTTPS-en érhető el.');
  } catch (error) {
    toast('A megosztás nem érhető el.');
  }
}
function articleSnapshot(a) {
  return {
    id: a.id || '',
    title: a.title || '',
    url: a.url || '',
    feedUrl: a.feedUrl || '',
    image: a.image || '',
    desc: a.desc || '',
    date: a.date instanceof Date ? a.date.toISOString() : a.date,
    author: a.author || '',
    categories: Array.isArray(a.categories) ? a.categories : []
  };
}
function isReadLaterArticle(a) {
  const id = typeof a === 'string' ? a : aid(a);
  return S.readLater.some(item => item.id === id);
}
function isUnreadReadLater(id) {
  return S.activeSpecialView === 'readLater' && S.readLater.some(item => item.id === id && !item.readAt);
}
function updateReadLaterNav() {
  const btn = $('readLaterBtn');
  if (!btn) return;
  const active = S.activeSpecialView === 'readLater';
  btn.classList.toggle('active', active);
  btn.classList.toggle('has-unread', S.readLater.some(item => !item.readAt));
  btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  btn.innerHTML = bookmarkIcon(active, 15);
}
function markReadLaterRead(id) {
  const item = S.readLater.find(item => item.id === id);
  if (!item || item.readAt) return;
  item.readAt = new Date().toISOString();
  saveReadLater();
  updateReadLaterNav();
}
function toggleReadLater(a) {
  const id = aid(a);
  const index = S.readLater.findIndex(item => item.id === id);
  const saved = index === -1;
  if (saved) {
    S.readLater.unshift({ id, savedAt: new Date().toISOString(), readAt: null, article: articleSnapshot(a) });
  } else {
    S.readLater.splice(index, 1);
  }
  saveReadLater();
  updateReadLaterNav();
  toast(saved ? 'Mentve.' : 'Eltávolítva.');
  return saved;
}
let activeNavWidget = null;
let navWidgetGlass = null;
function syncNavWidgetGlass() {
  const popup = activeNavWidget?.popup;
  if (!popup?.isConnected || !navWidgetGlass) return;
  const shell = document.querySelector('.app-shell');
  const headerBottom = $('navbar').getBoundingClientRect().bottom;
  shell.style.setProperty('--nav-toolbar-bottom', `${headerBottom}px`);
  const gap = parseFloat(getComputedStyle(shell).getPropertyValue('--nav-panel-gap'));
  if (popup.id === 'viewPanel') {
    const layout = $('content')?.querySelector(':scope > :is(.magazine-layout,.flip-layout,.grid-layout,.list-layout,.reader-layout,.read-later-view,.state-box)');
    const edge = layout?.getBoundingClientRect();
    if (edge?.width) {
      popup.style.setProperty('--view-content-right', `${window.innerWidth - edge.right + gap}px`);
    }
  }
  const r = popup.getBoundingClientRect();
  Object.assign(navWidgetGlass.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}
function showNavWidgetGlass(switching) {
  if (!navWidgetGlass) {
    navWidgetGlass = document.createElement('div');
    navWidgetGlass.className = 'nav-widget-glass';
    navWidgetGlass.setAttribute('aria-hidden', 'true');
    document.querySelector('.app-shell').append(navWidgetGlass);
    window.addEventListener('resize', syncNavWidgetGlass, { passive: true });
  }
  navWidgetGlass.classList.toggle('is-switching', switching);
  syncNavWidgetGlass();
  navWidgetGlass.classList.add('is-visible');
}
function setupHoverTapPopup(trigger, popup, openClass, options = {}) {
  if (!trigger || !popup) return;
  if (trigger._fluxPopupCleanup) trigger._fluxPopupCleanup();
  // Panels share a stacking context outside the navbar's own blur.
  document.querySelector('.app-shell').append(popup);
  let closeTimer = null;
  let pinnedByClick = false;
  const isOpen = () => popup.classList.contains(openClass);
  const isTouchMode = () => window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;
  const alignToToolbar = () => {
    if (window.innerWidth <= 900) return;
    popup.style.setProperty('--widget-popup-top-shift', '0px');
    const rect = popup.getBoundingClientRect();
    const transformValue = getComputedStyle(popup).transform;
    const translateY = transformValue === 'none' ? 0 : new DOMMatrixReadOnly(transformValue).m42;
    const naturalTop = rect.top - translateY;
    const toolbarBottom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 56;
    popup.style.setProperty('--widget-popup-top-shift', `${toolbarBottom + 10 - naturalTop}px`);
  };
  const close = (keepGlass = false) => {
    clearTimeout(closeTimer);
    pinnedByClick = false;
    popup.getAnimations().forEach(animation => animation.cancel());
    popup.classList.remove(openClass);
    if (activeNavWidget?.popup === popup) {
      activeNavWidget = null;
      if (!keepGlass) {
        navWidgetGlass?.classList.remove('is-visible');
      }
    }
  };
  const open = () => {
    clearTimeout(closeTimer);
    closeMobileFeedPanel();
    if (isOpen()) return;
    const switching = Boolean(activeNavWidget);
    activeNavWidget?.close(true);
    alignToToolbar();
    popup.classList.add(openClass);
    activeNavWidget = { popup, close, cancelClose: () => clearTimeout(closeTimer), scheduleClose: () => closeSoon() };
    showNavWidgetGlass(switching);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      popup.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
  };
  const sizeObserver = new ResizeObserver(() => {
    if (activeNavWidget?.popup === popup) syncNavWidgetGlass();
  });
  sizeObserver.observe(popup);
  if (popup.id === 'viewPanel' && $('content')) sizeObserver.observe($('content'));
  const closeSoon = () => {
    clearTimeout(closeTimer);
    if (!pinnedByClick) closeTimer = setTimeout(close, options.hoverCloseDelay ?? 150);
  };
  let lastPointerType = '';
  const onDocPointer = ev => {
    lastPointerType = ev.pointerType || '';
    if (options.keepOpenOnInteract && popup.contains(ev.target)) {
      pinnedByClick = true;
      clearTimeout(closeTimer);
    }
  };
  const onDocClick = ev => {
    if (!isOpen()) return;
    // The selected control may have been replaced while handling its click.
    const path = ev.composedPath?.() || [];
    if (path.includes(trigger) || path.includes(popup) || trigger.contains(ev.target) || popup.contains(ev.target)) return;
    if (ev.target.closest?.('#navF1, #navWeather, #viewBtn')) return;
    // Empty space between toolbar controls is not an outside-page dismissal.
    if (ev.target.closest?.('.nav-right') && !ev.target.closest?.('button,a,[role="button"]')) return;
    close();
  };
  const onClick = ev => {
    if (!options.toggleOnClick && (lastPointerType === 'mouse' || !isTouchMode())) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (options.pinOnMouseClick && (lastPointerType === 'mouse' || (!lastPointerType && !isTouchMode()))) {
      if (isOpen() && pinnedByClick) close();
      else {
        open();
        pinnedByClick = true;
        clearTimeout(closeTimer);
      }
      return;
    }
    isOpen() ? close() : open();
  };
  const onEnter = ev => {
    if (ev.pointerType !== 'mouse') return;
    // Keep the shared surface alive while moving to a click-only menu.
    activeNavWidget?.cancelClose();
    if (!options.toggleOnClick || options.hoverOpen) open();
  };
  const onLeave = ev => {
    if (ev.pointerType !== 'mouse') return;
    if (activeNavWidget?.popup === popup) closeSoon();
    else activeNavWidget?.scheduleClose();
  };
  trigger.addEventListener('click', onClick);
  trigger.addEventListener('pointerenter', onEnter);
  trigger.addEventListener('pointerleave', onLeave);
  popup.addEventListener('pointerenter', onEnter);
  popup.addEventListener('pointerleave', onLeave);
  document.addEventListener('pointerdown', onDocPointer);
  document.addEventListener('click', onDocClick);
  trigger._fluxPopupCleanup = () => {
    close();
    sizeObserver.disconnect();
    trigger.removeEventListener('click', onClick);
    trigger.removeEventListener('pointerenter', onEnter);
    trigger.removeEventListener('pointerleave', onLeave);
    popup.removeEventListener('pointerenter', onEnter);
    popup.removeEventListener('pointerleave', onLeave);
    document.removeEventListener('pointerdown', onDocPointer);
    document.removeEventListener('click', onDocClick);
    clearTimeout(closeTimer);
    popup.remove();
  };
}
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}
function renderSidebar() {
  const all = S.activeUrl === null && S.activeSpecialView !== 'readLater';
  let html = `<button class="nav-feed${all?' active':''}" data-feed-url="">Összes</button>`;
  S.feeds.forEach(f => {
    const active = S.activeSpecialView !== 'readLater' && S.activeUrl === f.url;
    html += `<button class="nav-feed${active?' active':''}" data-feed-url="${e(f.url)}">${e(f.name)}</button>`;
  });
  $('feedList').innerHTML = html;
  renderMobileFeedPanel();
}
function renderMobileFeedPanel() {
  const panel = $('mobileFeedPanel');
  if (!panel) return;
  const option = (url, label) => {
    const active = S.activeSpecialView !== 'readLater' && (url ? S.activeUrl === url : S.activeUrl === null);
    return `<button class="mobile-feed-option${active ? ' active' : ''}" type="button" data-feed-url="${e(url)}">${e(label)}</button>`;
  };
  const feeds = S.feeds.length ? S.feeds : DEFAULT_FEEDS.map(f => ({ name: f.label, url: f.url }));
  panel.innerHTML = option('', 'Összes') + feeds.map(f => option(f.url, f.name)).join('');
}
function closeMobileFeedPanel() {
  $('mobileFeedPanel')?.classList.remove('open');
}
function currentFeedArticles() {
  return S.activeUrl
    ? S.articles.filter(a => a.feedUrl === S.activeUrl).sort((a, b) => b.date - a.date)
    : interleaveArticles(S.articles);
}
function primarySectionRule(article) {
  const tokens = sectionTokens(article);
  return SECTION_RULES.find(rule => tokens.some(token =>
    rule.keys.some(rawKey => sectionTokenMatches(token, normalizeSectionText(rawKey)))
  )) || null;
}
function sectionTokens(article) {
  const categories = Array.isArray(article.categories) ? article.categories : String(article.categories || '').split(',');
  return categories.map(normalizeSectionText).filter(isUsableSectionToken);
}
function normalizeSectionText(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
function isUsableSectionToken(token) {
  return token.length >= 3 && token.length <= 40 && !/^https?/.test(token);
}
function sectionTokenMatches(token, key) {
  return token === key || (key.length >= 5 && token.includes(key)) || (token.length >= 5 && key.includes(token));
}
function openMobileFeedPanel() {
  renderMobileFeedPanel();
  const panel = $('mobileFeedPanel');
  if (!panel) return;
  panel.scrollTop = 0;
  panel.classList.add('open');
}
function destroySortableList(container) {
  if (container?._fluxSortable) {
    container._fluxSortable.destroy();
    container._fluxSortable = null;
  }
  container?.classList.remove('sorting');
}
function bindSortableList(container, items, afterMove) {
  destroySortableList(container);
  if (!window.Sortable) {
    console.warn('SortableJS is not available');
    return;
  }
  container._fluxSortable = Sortable.create(container, {
    animation: 150,
    handle: '.s-feed-drag',
    draggable: '.s-feed-item',
    ghostClass: 'sortable-ghost',
    chosenClass: 'sortable-chosen',
    dragClass: 'sortable-drag',
    forceFallback: true,
    fallbackClass: 'sortable-fallback',
    fallbackOnBody: true,
    onStart: () => container.classList.add('sorting'),
    onEnd: () => {
      container.classList.remove('sorting');
      const byId = new Map(items.map(item => [item.url || item.id, item]));
      const ordered = [...container.querySelectorAll('.s-feed-item')]
        .map(row => byId.get(row.dataset.id))
        .filter(Boolean);
      if (ordered.length !== items.length) return;
      items.splice(0, items.length, ...ordered);
      afterMove();
    }
  });
}
function settingsRow(o) {
  return `<div class="s-feed-item" data-kind="${o.kind}" data-id="${e(o.id)}" data-idx="${o.i}">
    <span class="s-feed-drag" title="Átrendezés"><span class="s-feed-grip">⠿</span></span>
    ${o.icon ? `<span style="flex-shrink:0;padding-top:3px">${o.icon}</span>` : ''}
    <div style="flex:1;min-width:0">
      <input class="s-feed-name" data-field="name" value="${e(o.name)}">
      <input class="s-feed-url" data-field="url" value="${e(o.url)}" title="${o.title}" ${o.placeholder ? `placeholder="${o.placeholder}"` : ''}>
    </div>
    <button class="s-feed-del" data-act="delete"${o.icon ? ' style="margin-top:1px"' : ''}>✕</button>
  </div>`;
}
function renderSFeeds() {
  const c = $('sFeedList');
  if (!S.feeds.length) { destroySortableList(c); c.innerHTML = '<div style="font-size:.78rem;color:var(--muted)">Nincs feed.</div>'; return; }
  c.innerHTML = S.feeds.map((f, i) => settingsRow({
    kind: 'feed', id: f.url, i, total: S.feeds.length, name: f.name, url: f.url,
    title: 'Feed URL — kattints a szerkesztéshez'
  })).join('');
  bindSortableList(c, S.feeds, () => { saveFeeds(); renderSFeeds(); renderSidebar(); renderArticles(); });
}
function selectFeed(url) {
  S.activeUrl = url;
  S.activeCategory = null;
  S.activeSpecialView = null;
  saveSettings();
  updateReadLaterNav();
  renderSidebar();
  renderArticles();
}
function confirmDialog(message, onConfirm, onCancel, opts = {}) {
  $('confirmTitle').textContent = opts.title || 'Megerősítés';
  $('confirmOk').textContent = opts.okLabel || 'OK';
  $('confirmOk').className = 'btn ' + (opts.danger !== false ? 'btn-danger' : 'btn-primary');
  $('confirmMsg').textContent = message;
  $('confirmModal').classList.add('open');
  $('confirmBg').classList.add('open');
  $('confirmOk').onclick = () => { closeConfirmModal(); onConfirm(); };
  $('confirmCancel').onclick = () => { closeConfirmModal(); if (onCancel) onCancel(); };
}
function closeConfirmModal() {
  $('confirmModal').classList.remove('open');
  $('confirmBg').classList.remove('open');
}
function deleteFeed(url) {
  const f = S.feeds.find(f => f.url === url);
  confirmDialog(`"${f?.name || url}" feed törlése visszavonhatatlan.`, () => {
    S.feeds = S.feeds.filter(f => f.url !== url);
    S.articles = S.articles.filter(a => a.feedUrl !== url);
    Fetcher.bust(url);
    if (S.activeUrl === url) S.activeUrl = null;
    saveFeeds();
    renderSidebar();
    renderSFeeds();
    renderArticles();
    toast('Feed törölve.');
  }, null, { title: 'Feed törlése', okLabel: 'Törlés' });
}
function renameFeed(url, name) {
  const f = S.feeds.find(f => f.url === url);
  if (f && name.trim()) { f.name = name.trim(); saveFeeds(); renderSidebar(); }
}
function renameFeedUrl(oldUrl, newUrl, inputEl) {
  newUrl = newUrl.trim();
  if (!newUrl || newUrl === oldUrl) return;
  const f = S.feeds.find(f => f.url === oldUrl);
  if (!f) return;
  confirmDialog(`URL módosítása erre:\n${newUrl}`, () => {
    S.articles = S.articles.filter(a => a.feedUrl !== oldUrl);
    f.url = newUrl;
    saveFeeds(); renderSFeeds(); renderSidebar(); refreshAll();
  }, () => {
    if (inputEl) inputEl.value = oldUrl;
  }, { title: 'URL módosítása', okLabel: 'Mentés', danger: false });
}
function renameYtChannelName(id, name) {
  const ch = S.ytChannels.find(c => c.id === id);
  if (ch && name.trim()) { ch.name = name.trim(); saveYtChannels(); }
}
function renameYtChannelUrl(oldId, newId, inputEl) {
  newId = newId.trim();
  if (!newId || newId === oldId) return;
  const ch = S.ytChannels.find(c => c.id === oldId);
  if (!ch) return;
  confirmDialog(`Csatorna ID módosítása erre:\n${newId}`, () => {
    if (newId.startsWith('http')) { ch.idType = 'url'; ch.id = newId; }
    else if (newId.startsWith('@')) { ch.idType = 'handle'; ch.id = newId.slice(1); }
    else if (/^UC[A-Za-z0-9_\-]{22}$/.test(newId)) { ch.idType = 'id'; ch.id = newId; }
    else { ch.idType = 'handle'; ch.id = newId; }
    saveYtChannels();
    ytVideos = ytVideos.filter(v => v.channelId !== oldId);
    renderSYtChannels(); refreshYtFeed();
  }, () => {
    if (inputEl) inputEl.value = oldId;
  }, { title: 'Csatorna módosítása', okLabel: 'Mentés', danger: false });
}
function interleaveArticles(articles) {
  const byFeed = {};
  S.feeds.forEach(f => { byFeed[f.url] = []; });
  articles.forEach(a => { if (byFeed[a.feedUrl]) byFeed[a.feedUrl].push(a); });
  return S.feeds.flatMap(f => (byFeed[f.url] || []).sort((a, b) => b.date - a.date));
}
function selectCategory(cat) {
  S.activeSpecialView = null;
  S.activeCategory = (S.activeCategory === cat) ? null : cat;
  updateReadLaterNav();
  renderArticles();
}
function renderArticles(options = {}) {
  updateReadLaterNav();
  if (S.activeSpecialView === 'readLater') {
    const articles = S.readLater
      .slice()
      .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt))
      .map(item => ({ ...item.article, date: new Date(item.article.date) }));
    if (!articles.length) {
      $('content').classList.remove('flip-view');
      $('content').innerHTML = `<div class="read-later-view"><div class="read-later-head"><div class="read-later-title">${bookmarkIcon(true, 15)}<span>Mentett cikkek</span></div><button class="read-later-close" type="button" title="Vissza" aria-label="Vissza">×</button></div><div class="state-box"><div class="icon">${bookmarkIcon(false, 34)}</div><div class="title">Nincsenek mentett cikkek</div><div class="desc">A cikkolvasóban tudsz cikkeket későbbre menteni.</div></div></div>`;
      return;
    }
    Renderer.render(articles, 'list');
    $('content').innerHTML = `<div class="read-later-view"><div class="read-later-head"><div class="read-later-title">${bookmarkIcon(true, 15)}<span>Mentett cikkek</span></div><button class="read-later-close" type="button" title="Vissza" aria-label="Vissza">×</button></div>${$('content').innerHTML}</div>`;
    return;
  }
  if (!S.feeds.length) {
    $('content').classList.remove('flip-view');
    $('content').innerHTML = `<div class="state-box"><div class="icon">📰</div><div class="title">Nincs feed hozzáadva</div><div class="desc">Kattints a "Feed hozzáadása" gombra.</div></div>`;
    injectYtSidebar();
    return;
  }
  let articles = currentFeedArticles();
  if (S.activeCategory) {
    articles = articles.filter(a => a.categories && a.categories.includes(S.activeCategory));
  }
  if (S.sectionView) renderSidebar();
  const flipAnchor = options.resetFlip ? null : currentFlipAnchor();
  if (options.resetFlip) flipPageIndex = 0;
  const preservedYtPlayer = $('content').querySelector('.yt-sidebar.yt-player-active');
  if (preservedYtPlayer) preservedYtPlayer.remove();
  Renderer.render(articles);
  if (preservedYtPlayer) {
    placeYtSidebar($('content'), preservedYtPlayer);
    requestAnimationFrame(syncYtMiniPlayer);
  } else {
    injectYtSidebar();
  }
  if (flipAnchor) requestAnimationFrame(() => restoreFlipAnchor(flipAnchor));
}
const LAYOUT_ICONS = {
  grid:     `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="1" width="6" height="6" rx="1.5"/><rect x="9" y="1" width="6" height="6" rx="1.5"/><rect x="1" y="9" width="6" height="6" rx="1.5"/><rect x="9" y="9" width="6" height="6" rx="1.5"/></svg>`,
  list:     `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><line x1="5" y1="4" x2="14" y2="4"/><line x1="5" y1="8" x2="14" y2="8"/><line x1="5" y1="12" x2="14" y2="12"/><circle cx="2" cy="4" r="1" fill="currentColor" stroke="none"/><circle cx="2" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="2" cy="12" r="1" fill="currentColor" stroke="none"/></svg>`,
  magazine: `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="1" width="9" height="9" rx="1.5"/><rect x="12" y="1" width="3" height="4" rx="1"/><rect x="12" y="7" width="3" height="3" rx="1"/><rect x="1" y="12" width="14" height="3" rx="1"/></svg>`,
  reader:   `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><line x1="2" y1="4" x2="14" y2="4"/><line x1="2" y1="7" x2="14" y2="7"/><line x1="2" y1="10" x2="10" y2="10"/><line x1="2" y1="13" x2="7" y2="13"/></svg>`,
  flip:     `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M2 2.5h8.5A1.5 1.5 0 0 1 12 4v9.5H3.5A1.5 1.5 0 0 1 2 12V2.5Z"/><path d="M12 5.5h2v8H5.5"/><path d="M4.5 5h5M4.5 7.5h3.5"/></svg>`
};
const LAYOUT_ORDER = ['magazine','flip','grid','list','reader'];
function updateLayoutBtns() {
  const coverSetting = $('flipCoverSetting');
  if (coverSetting) coverSetting.hidden = S.layout !== 'flip';
  document.querySelectorAll('.v-layout-btn[data-layout]').forEach(b =>
    b.classList.toggle('active', b.dataset.layout === S.layout)
  );
}
function setLayout(layout) {
  S.layout = layout;
  saveSettings();
  updateLayoutBtns();
  renderArticles();
}
async function refreshAll(bust = false) {
  if (bust) S.feeds.forEach(f => Fetcher.bust(f.url));
  const prevSig = S.articles.slice(0, 40).map(a => `${a.id}@${a.date?.getTime()}`).join('|');
  const hadArticles = S.articles.length > 0;
  let loadedAny = false;
  setLoading(true);
  await Promise.all(S.feeds.map(async f => {
    const arts = await Fetcher.get(f.url, bust).catch(() => null);
    if (arts && arts.length) {
      loadedAny = true;
      S.articles = S.articles.filter(a => a.feedUrl !== f.url);
      S.articles.push(...arts);
    }
  }));
  S.articles.sort((a, b) => b.date - a.date);
  setLoading(false);
  const newSig = S.articles.slice(0, 40).map(a => `${a.id}@${a.date?.getTime()}`).join('|');
  const changed = newSig !== prevSig;
  const hasVisibleArticles = Boolean($('content')?.querySelector('.ix-article, .ix-card, .ix-text-fill, .ix-hero, .grid-layout, .list-layout, .reader-layout, .magazine-layout, .flip-layout'));
  if (loadedAny) {
    S.lastUpdated = new Date().toISOString();
    if ((changed || !hasVisibleArticles) && !activeArticleMode) renderArticles();
    saveArticles();
    saveSettings();
  } else if (hadArticles && !activeArticleMode) {
    renderArticles();
  }
  if (hadArticles) toast(loadedAny ? (changed ? 'Frissítve.' : 'Nincs új cikk.') : 'Nem sikerült frissíteni.');
  return { changed, loadedAny };
}
function setLoading(on) {
  if (activeArticleMode) return;
  if (on) {
    const content = $('content');
    const hasContent = content.querySelector('.ix-article, .ix-card, .ix-text-fill, .ix-hero, .flip-story');
    if (!hasContent) {
      content.innerHTML = `<div class="state-box"><div class="spinner"></div></div>`;
    }
  }
}
function setupPullToRefresh() {
  const pull = $('pullRefresh');
  const content = $('content');
  if (!pull || !content || !window.matchMedia?.('(pointer: coarse)').matches) return;
  const icon = pull.querySelector('.pull-refresh-icon');
  const label = pull.querySelector('.pull-refresh-label');
  let tracking = false;
  let refreshing = false;
  let startX = 0;
  let startY = 0;
  let distance = 0;

  const reset = () => {
    tracking = false;
    distance = 0;
    pull.style.removeProperty('--pull-distance');
    pull.dataset.state = '';
    pull.setAttribute('aria-hidden', 'true');
    if (icon) icon.textContent = '↓';
    if (label) label.textContent = 'HÚZD LE A FRISSÍTÉSHEZ';
  };
  const blocked = () => activeArticleMode ||
    content.scrollTop > 0 ||
    (S.layout === 'flip' && flipPageIndex > 0) ||
    document.querySelector('.modal.open, .overlay.open, .confirm-bg.open, .sp-page.open, .view-panel.open, .mobile-feed-panel.open, .article-modal-layer.open');

  document.addEventListener('touchstart', ev => {
    if (ev.target.closest?.('#settingsBtn') || refreshing || ev.touches.length !== 1 || blocked()) {
      tracking = false;
      return;
    }
    tracking = true;
    startX = ev.touches[0].clientX;
    startY = ev.touches[0].clientY;
    distance = 0;
  }, { passive: true });

  document.addEventListener('touchmove', ev => {
    if (!tracking || ev.touches.length !== 1) return;
    const deltaX = ev.touches[0].clientX - startX;
    const deltaY = ev.touches[0].clientY - startY;
    if (deltaY <= 0 || Math.abs(deltaX) > deltaY || blocked()) {
      reset();
      return;
    }
    ev.preventDefault();
    distance = Math.min(104, deltaY * .52);
    const ready = distance >= PULL_REFRESH_THRESHOLD;
    pull.style.setProperty('--pull-distance', `${distance}px`);
    pull.dataset.state = ready ? 'ready' : 'pulling';
    pull.setAttribute('aria-hidden', 'false');
    if (icon) icon.textContent = ready ? '↑' : '↓';
    if (label) label.textContent = ready ? 'ENGEDD EL A FRISSÍTÉSHEZ' : 'HÚZD LE A FRISSÍTÉSHEZ';
  }, { passive: false });

  const finish = async () => {
    if (!tracking) return;
    const shouldRefresh = distance >= PULL_REFRESH_THRESHOLD;
    tracking = false;
    if (!shouldRefresh) {
      reset();
      return;
    }
    refreshing = true;
    pull.dataset.state = 'refreshing';
    pull.style.setProperty('--pull-distance', '52px');
    if (icon) icon.textContent = '↻';
    if (label) label.textContent = 'FRISSÍTÉS';
    try {
      // Use exactly the browser reload path, including a fresh app lifecycle.
      window.location.reload();
    } finally {
      refreshing = false;
      setTimeout(reset, 450);
    }
  };

  document.addEventListener('touchend', finish, { passive: true });
  document.addEventListener('touchcancel', reset, { passive: true });
}
function setupArticleSwipeBack() {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return;
  const cfg = {
    startSlop: 14,
    verticalCancel: 36,
    verticalLimit: 90,
    nativeEdgeWidth: 28,
    horizontalBias: 1.25,
    dragFriction: .96,
    backdropReveal: 72,
    maxDragRatio: .9,
    closeMs: 350,
    cancelMs: 260
  };
  let gesture = null;

  const articleTarget = target => {
    if (!activeArticleMode || !target?.closest) return null;
    return target.closest('.article-view');
  };
  const swipeSurfaceFor = view => {
    if (activeArticleMode === 'modal') return view.closest('.article-sheet') || view;
    return view.closest('.article-page-layer') || view;
  };
  const clearView = view => {
    view.classList.remove('article-swipe-surface', 'article-swipe-active', 'article-swipe-cancel', 'article-swipe-close', 'article-swipe-forward-open');
    view.style.removeProperty('--article-swipe-x');
    view.style.removeProperty('--article-swipe-shadow');
  };
  const setUnderlayX = x => {
    document.body.style.setProperty('--article-underlay-x', `${x}px`);
  };
  const clearUnderlay = () => {
    document.body.classList.remove('article-swipe-reveal', 'article-swipe-underlay-cancel', 'article-swipe-underlay-close');
    document.body.style.removeProperty('--article-underlay-x');
    $('articleModalLayer')?.classList.remove('article-swipe-underlay');
  };
  const revealUnderlay = () => {
    document.body.classList.add('article-swipe-reveal');
    if (activeArticleMode === 'modal') {
      $('articleModalLayer')?.classList.add('article-swipe-underlay');
    }
  };
  const closePreparedForward = current => {
    if (!current?.view) return;
    clearView(current.view);
    if (current.mode === 'modal') closeArticleModal();
    else closeArticlePageLayer();
    activeArticleMode = null;
  };
  const reset = () => {
    const current = gesture;
    if (current?.kind === 'forward') closePreparedForward(current);
    else if (current?.view) clearView(current.view);
    clearUnderlay();
    gesture = null;
  };
  const setDrag = dx => {
    if (!gesture?.view) return;
    const dragX = Math.min(window.innerWidth * cfg.maxDragRatio, dx * cfg.dragFriction);
    const progress = Math.min(1, dragX / window.innerWidth);
    const underlayX = -cfg.backdropReveal * (1 - progress);
    const shadow = Math.min(1, dragX / (window.innerWidth * .45));
    revealUnderlay();
    setUnderlayX(underlayX);
    gesture.view.classList.add('article-swipe-surface', 'article-swipe-active');
    gesture.view.style.setProperty('--article-swipe-x', `${dragX}px`);
    gesture.view.style.setProperty('--article-swipe-shadow', String(shadow));
  };
  const cancel = () => {
    const view = gesture?.view;
    gesture = null;
    if (!view) return;
    view.classList.add('article-swipe-cancel');
    document.body.classList.add('article-swipe-underlay-cancel');
    view.style.setProperty('--article-swipe-x', '0px');
    view.style.setProperty('--article-swipe-shadow', '0');
    setUnderlayX(-cfg.backdropReveal);
    setTimeout(() => {
      clearView(view);
      clearUnderlay();
    }, cfg.cancelMs);
  };
  const prepareForward = () => {
    const record = lastClosedArticle;
    if (!record || activeArticleMode) return null;
    const layer = record.mode === 'modal' ? $('articleModalLayer') : $('articlePageLayer');
    const scroll = record.mode === 'modal'
      ? layer?.querySelector('.article-scroll')
      : layer?.querySelector('.article-page-scroll');
    const article = scroll?.querySelector(`.article-view[data-article-id="${CSS.escape(record.id)}"]`);
    if (!layer || !scroll || !article) return null;
    const view = record.mode === 'modal' ? layer.querySelector('.article-sheet') : layer;
    activeArticleMode = record.mode;
    setScrollTopInstant(scroll, record.scrollTop ?? articleScrollTopFor(record.id));
    if (record.mode === 'modal') document.body.classList.add('article-modal-open');
    layer.classList.add('open');
    view.classList.add('article-swipe-surface', 'article-swipe-active');
    view.style.setProperty('--article-swipe-x', `${window.innerWidth}px`);
    view.style.setProperty('--article-swipe-shadow', '1');
    return { id: record.id, mode: record.mode, view, scroll, scrollTop: record.scrollTop };
  };
  const setForwardDrag = dx => {
    if (!gesture?.view) return;
    const dragX = Math.min(window.innerWidth * cfg.maxDragRatio, dx * cfg.dragFriction);
    const progress = Math.min(1, dragX / window.innerWidth);
    gesture.view.style.setProperty('--article-swipe-x', `${window.innerWidth - dragX}px`);
    gesture.view.style.setProperty('--article-swipe-shadow', String(1 - progress));
  };
  const cancelForward = () => {
    const current = gesture;
    gesture = null;
    if (!current?.view) return reset();
    current.view.classList.add('article-swipe-cancel');
    current.view.style.setProperty('--article-swipe-x', `${window.innerWidth}px`);
    current.view.style.setProperty('--article-swipe-shadow', '1');
    setTimeout(() => closePreparedForward(current), cfg.cancelMs);
  };
  const commitForward = () => {
    const current = gesture;
    gesture = null;
    if (!current?.view) return reset();
    current.view.classList.add('article-swipe-forward-open');
    current.view.style.setProperty('--article-swipe-x', '0px');
    current.view.style.setProperty('--article-swipe-shadow', '0');
    setTimeout(() => {
      clearView(current.view);
      setScrollTopInstant(current.scroll, current.scrollTop ?? articleScrollTopFor(current.id));
      lastClosedArticle = null;
      if (history.state?.flux !== 'article') history.forward();
    }, cfg.closeMs);
  };
  const commit = () => {
    const view = gesture?.view;
    gesture = null;
    if (!view) return closeArticleView();
    const shouldPopHistory = history.state?.flux === 'article';
    saveArticleHistoryScroll();
    if (shouldPopHistory) {
      pendingArticleSwipeClose = true;
      // Change history while the reader is still intact, so native forward
      // navigation can restore the complete reader state.
      history.back();
    }
    view.classList.add('article-swipe-close');
    document.body.classList.add('article-swipe-underlay-close');
    view.style.setProperty('--article-swipe-x', `${window.innerWidth}px`);
    view.style.setProperty('--article-swipe-shadow', '1');
    setUnderlayX(0);
    setTimeout(() => {
      pendingArticleSwipeClose = false;
      finishArticleClose();
    }, cfg.closeMs);
  };

  document.addEventListener('touchstart', ev => {
    if (ev.touches.length !== 1) {
      reset();
      return;
    }
    const point = ev.touches[0];
    if (!activeArticleMode && lastClosedArticle && history.state?.flux !== 'article' && point.clientX >= window.innerWidth - cfg.nativeEdgeWidth && !ev.target.closest('.ix-topic-photo-carousel, .ix-topic-ticker')) {
      // Keep Safari's native forward card from running beside the Flux card.
      ev.preventDefault();
      gesture = {
        kind: 'forward',
        state: 'tracking',
        startX: point.clientX,
        startY: point.clientY,
        lastX: point.clientX,
        lastY: point.clientY
      };
      return;
    }
    const article = articleTarget(ev.target);
    if (!article || point.clientX <= cfg.nativeEdgeWidth) {
      reset();
      return;
    }
    gesture = {
      kind: 'back',
      state: 'tracking',
      view: swipeSurfaceFor(article),
      startX: point.clientX,
      startY: point.clientY,
      lastX: point.clientX,
      lastY: point.clientY
    };
  }, { passive: false });

  document.addEventListener('touchmove', ev => {
    if (!gesture || ev.touches.length !== 1) return;
    gesture.lastX = ev.touches[0].clientX;
    gesture.lastY = ev.touches[0].clientY;
    const dx = gesture.lastX - gesture.startX;
    const dy = gesture.lastY - gesture.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (gesture.kind === 'forward') {
      const forwardDx = gesture.startX - gesture.lastX;
      if (forwardDx < -cfg.startSlop || (absY > cfg.verticalCancel && absY > absX)) {
        gesture.view ? cancelForward() : reset();
        return;
      }
      if (forwardDx > cfg.startSlop && absX > absY * cfg.horizontalBias) {
        if (!gesture.view) {
          const prepared = prepareForward();
          if (!prepared) {
            reset();
            return;
          }
          gesture.view = prepared.view;
          gesture.scroll = prepared.scroll;
          gesture.scrollTop = prepared.scrollTop;
          gesture.mode = prepared.mode;
          gesture.articleId = prepared.id;
        }
        gesture.state = 'forward-dragging';
        setForwardDrag(forwardDx);
        ev.preventDefault();
      }
      return;
    }

    if (dx < -cfg.startSlop || (absY > cfg.verticalCancel && absY > absX)) {
      reset();
      return;
    }
    if (dx > cfg.startSlop && absX > absY * cfg.horizontalBias) {
      gesture.state = 'dragging';
      setDrag(dx);
      ev.preventDefault();
    }
  }, { passive: false });

  document.addEventListener('touchend', ev => {
    if (!gesture) return;
    if (gesture.kind === 'forward') {
      const dx = gesture.startX - gesture.lastX;
      const shouldOpen = gesture.state === 'forward-dragging' &&
        dx >= ARTICLE_SWIPE_BACK_THRESHOLD &&
        Math.abs(gesture.lastY - gesture.startY) < cfg.verticalLimit;
      if (shouldOpen) {
        ev.preventDefault();
        commitForward();
      } else if (gesture.view) {
        cancelForward();
      } else {
        reset();
      }
      return;
    }
    const dx = gesture.lastX - gesture.startX;
    const dy = gesture.lastY - gesture.startY;
    const shouldClose = gesture.state === 'dragging' &&
      dx >= ARTICLE_SWIPE_BACK_THRESHOLD &&
      Math.abs(dy) < cfg.verticalLimit;

    if (shouldClose) {
      ev.preventDefault();
      commit();
      return;
    }
    gesture.state === 'dragging' ? cancel() : reset();
  }, { passive: false });
  document.addEventListener('touchcancel', reset, { passive: true });
}
function buildSettingsUI() {
  const darkPreview = S.theme === 'dark' || (S.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  $('presetGrid').innerHTML = Object.entries(PRESETS).map(([k, p]) => {
    const preview = darkPreview ? p.dark : p.light;
    return `
    <div class="preset-wrap">
      <div class="preset-card${S.preset===k?' active':''}" data-preset="${k}">
        <div class="preset-preview">
          <div class="pp-top" style="background:${preview.bg}"></div>
          <div class="pp-bot" style="background:${preview.card}">
            <div class="pp-dot" style="background:${preview.ac}"></div>
            <div class="pp-dot" style="background:${preview.bg}"></div>
          </div>
        </div>
      </div>
      <div class="preset-name">${p.name}</div>
    </div>`;
  }).join('');
  $('swatchRow').innerHTML = SWATCHES.map(c => `
    <div class="swatch${S.customAccent===c?' active':''}" style="background:${c}" data-color="${c}"></div>
  `).join('') + `<input type="color" id="accentPicker" title="Egyéni szín" value="${S.customAccent || PRESETS.default.light.ac}">`;
  $('accentPicker').addEventListener('input', ev => setAccent(ev.target.value));
  $('fontSlider').value = S.fontSize;
  document.querySelectorAll('.reader-mode-btn[data-reader-mode]').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.readerMode === S.readerMode)
  );
  document.querySelectorAll('[data-setting]').forEach(input => {
    if (input.type === 'checkbox' && input.dataset.setting in S) input.checked = !!S[input.dataset.setting];
  });
  $('suggestions').innerHTML = SUGGESTIONS.map(s =>
    `<button class="chip" type="button" data-url="${e(s.url)}" data-label="${e(s.label)}">${e(s.label)}</button>`
  ).join('');
}
function setPreset(p) {
  S.preset = p; S.customAccent = null; saveSettings(); Theme.apply(); buildSettingsUI();
}
function setAccent(c) {
  S.customAccent = c; saveSettings(); Theme.apply(); Theme._syncUI();
}
let pendingFeed = null;
function clearFeedSelection() {
  pendingFeed = null;
  $('feedName').value = '';
  $('feedName').disabled = true;
  $('confirmAdd').disabled = true;
  document.querySelectorAll('#addModal .feed-choice.active, #addModal .chip.active').forEach(el => el.classList.remove('active'));
}
function setFeedAddTab(tab) {
  document.querySelectorAll('.feed-add-tab').forEach(button => {
    const active = button.dataset.feedTab === tab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.feed-tab-panel').forEach(panel => {
    const active = panel.id === (tab === 'offers' ? 'feedOffersPanel' : 'feedSearchPanel');
    panel.classList.toggle('active', active);
    panel.hidden = !active;
  });
  $('feedErr').classList.remove('show');
  clearFeedSelection();
  if (tab === 'search') setTimeout(() => $('feedUrl').focus(), 0);
}
function openAddModal() {
  $('feedUrl').value = '';
  $('feedErr').textContent = 'Nem sikerült betölteni a feedet. Ellenőrizd az URL-t.';
  $('feedErr').classList.remove('show');
  clearFeedChoices();
  $('confirmAdd').textContent = 'Hozzáadás';
  setFeedAddTab('search');
  $('addModal').classList.add('open');
  $('overlay').classList.add('open');
  setTimeout(() => $('feedUrl').focus(), 80);
}
function closeAddModal() {
  $('addModal').classList.remove('open');
  $('overlay').classList.remove('open');
  clearFeedChoices();
  clearFeedSelection();
}
function clearFeedChoices() {
  const list = $('feedChoiceList');
  if (!list) return;
  list.innerHTML = '';
  list.classList.remove('show');
}
function renderFeedChoices(results, selectFirst = false) {
  const list = $('feedChoiceList');
  if (!list) return;
  list.innerHTML = results.map(r => `<button class="feed-choice" type="button" data-url="${e(r.url)}" data-name="${e(r.name)}">
    <span class="feed-choice-mark">RSS</span>
    <span class="feed-choice-main">
      <span class="feed-choice-name">${e(r.name)}</span>
      <span class="feed-choice-meta">${e(r.site || r.url)}</span>
    </span>
  </button>`).join('');
  list.classList.toggle('show', results.length > 0);
  if (selectFirst && results[0]) {
    selectFeedCandidate(results[0].url, results[0].name, list.querySelector('.feed-choice'));
  }
}
function selectFeedCandidate(url, name, element) {
  pendingFeed = { url, name: name || '' };
  $('feedName').value = name || '';
  $('feedName').disabled = false;
  $('confirmAdd').disabled = false;
  $('feedErr').classList.remove('show');
  document.querySelectorAll('#addModal .feed-choice.active, #addModal .chip.active').forEach(el => el.classList.remove('active'));
  element?.classList.add('active');
}
async function fetchFeedLookup(input) {
  const response = await fetchT(FEED_API + encodeURIComponent(input), { cache: 'no-store' }, 12000);
  if (!response.ok) return null;
  const data = await response.json();
  if (Array.isArray(data?.results)) return { results: data.results.filter(r => r.url && r.name) };
  if (data?.feed?.url) return { feed: data.feed };
  return null;
}
function isLikelyFeedUrl(input) {
  return /^https?:\/\//i.test(input) || /\.[a-z]{2,}(?:\/|$)/i.test(input);
}
async function searchFeeds() {
  const input = $('feedUrl').value.trim();
  if (!input) return;
  const btn = $('searchFeedBtn');
  btn.disabled = true;
  $('feedErr').classList.remove('show');
  clearFeedChoices();
  clearFeedSelection();
  const lookup = await fetchFeedLookup(input).catch(() => null);
  if (lookup?.results) {
    if (!lookup.results.length) {
      $('feedErr').textContent = 'Nem találtam feedet. Próbálj pontosabb nevet vagy weboldal/RSS URL-t.';
      $('feedErr').classList.add('show');
      btn.disabled = false;
      return;
    }
    renderFeedChoices(lookup.results, true);
    btn.disabled = false;
    return;
  }
  if (lookup?.feed?.url) {
    renderFeedChoices([lookup.feed], true);
    btn.disabled = false;
    return;
  }
  $('feedErr').textContent = isLikelyFeedUrl(input)
    ? 'Nem találtam érvényes RSS vagy Atom feedet ezen a címen.'
    : 'Nem találtam feedet. Próbálj pontosabb nevet vagy webcímet.';
  $('feedErr').classList.add('show');
  btn.disabled = false;
}
async function addSelectedFeed() {
  if (!pendingFeed?.url) return;
  const { url } = pendingFeed;
  if (S.feeds.find(f => f.url === url)) { toast('Ez a feed már létezik.'); closeAddModal(); return; }
  const btn = $('confirmAdd');
  btn.disabled = true;
  btn.textContent = 'Betöltés...';
  $('feedErr').classList.remove('show');
  const articles = await Fetcher.get(url).catch(() => []);
  if (!articles.length) {
    $('feedErr').textContent = 'Nem sikerült betölteni a feedet. Ellenőrizd az URL-t.';
    $('feedErr').classList.add('show');
    btn.disabled = false; btn.textContent = 'Hozzáadás';
    return;
  }
  let name = $('feedName').value.trim();
  if (!name) {
    name = pendingFeed.name;
    try { name ||= new URL(url).hostname.replace(/^www\./,'').split('.')[0]; name = name[0].toUpperCase() + name.slice(1); }
    catch(e) { name = url; }
  }
  S.feeds.push({ url, name });
  S.articles = S.articles.filter(a => a.feedUrl !== url);
  S.articles.push(...articles);
  S.articles.sort((a, b) => b.date - a.date);
  saveFeeds();
  renderSidebar();
  renderSFeeds();
  closeAddModal();
  renderArticles();
  toast(`"${name}" hozzáadva!`);
}
function bindEvents() {
  const scrollHome = () => document.querySelector('.content').scrollTo({ top: 0, behavior: 'smooth' });
  const logo = $('homeLogo');
  let logoPressTimer = null;
  let logoLongPressed = false;
  const canLongPressLogo = () => window.matchMedia?.('(hover: none), (pointer: coarse)').matches;
  const clearLogoPress = () => {
    clearTimeout(logoPressTimer);
    logoPressTimer = null;
  };
  logo.addEventListener('pointerdown', ev => {
    if (!canLongPressLogo()) return;
    clearLogoPress();
    logoLongPressed = false;
    logoPressTimer = setTimeout(() => {
      logoLongPressed = true;
      openMobileFeedPanel();
    }, 520);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => logo.addEventListener(type, clearLogoPress));
  logo.addEventListener('contextmenu', ev => {
    if (!canLongPressLogo()) return;
    ev.preventDefault();
  });
  logo.addEventListener('click', ev => {
    if (logoLongPressed) {
      ev.preventDefault();
      ev.stopPropagation();
      logoLongPressed = false;
      return;
    }
    closeMobileFeedPanel();
    if (S.layout === 'flip') {
      rewindFlipToStart();
      return;
    }
    scrollHome();
  });
  document.addEventListener('pointerup', ev => {
    if (!window.matchMedia?.('(max-width: 720px)').matches) return;
    if (ev.clientY > 14) return;
    if (ev.target.closest('button,a,input,textarea,select,[role="button"],.view-panel,.sp-page,.modal')) return;
    const content = $('content');
    if (content) content.scrollTo({ top: 0, behavior: 'smooth' });
  }, { passive: true });
  document.addEventListener('click', ev => {
    if (ev.target.closest('[data-cover-next]')) {
      if (!flipAnimating && !flipGesture && S.layout === 'flip') {
        if (beginFlipGesture(1)) { flipGesture.progress = 1; finishFlipGesture(true); }
      }
      return;
    }
    const mobileFeed = ev.target.closest('.mobile-feed-option[data-feed-url]');
    if (mobileFeed) {
      selectFeed(mobileFeed.dataset.feedUrl || null);
      closeMobileFeedPanel();
      return;
    }
    const feedPanel = $('mobileFeedPanel');
    if (feedPanel?.classList.contains('open') && !feedPanel.contains(ev.target) && !logo.contains(ev.target)) {
      closeMobileFeedPanel();
    }
    if (ev.target.closest('.read-later-close')) {
      S.activeSpecialView = null;
      renderSidebar();
      renderArticles();
      return;
    }
    const saveBtn = ev.target.closest('.article-save-btn[data-save-id]');
    if (saveBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      const article = articleMap[saveBtn.dataset.saveId];
      if (!article) return;
      const saved = toggleReadLater(article);
      saveBtn.classList.toggle('saved', saved);
      saveBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
      saveBtn.setAttribute('title', saved ? 'Mentve' : 'Mentés későbbre');
      saveBtn.setAttribute('aria-label', saved ? 'Mentve' : 'Mentés későbbre');
      saveBtn.innerHTML = bookmarkIcon(saved, 18);
      if (S.activeSpecialView === 'readLater' && !saved) renderArticles();
      return;
    }
    const shareBtn = ev.target.closest('.article-share-btn[data-share-id]');
    if (shareBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      shareArticle(articleMap[shareBtn.dataset.shareId]);
      return;
    }
    const readBtn = ev.target.closest('.article-read-btn[data-read-id]');
    if (readBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleArticleSpeech(readBtn.dataset.readId);
      return;
    }
    if (ev.target.closest('.ix-footer-brand')) return scrollHome();
    if (ev.target.closest('.article-back')) closeArticleView();
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.matches('.s-feed-item input')) ev.target.blur();
  });
  document.addEventListener('focusout', ev => {
    const input = ev.target.closest('.s-feed-item input[data-field]');
    if (!input) return;
    const row = input.closest('.s-feed-item'), id = row.dataset.id;
    if (row.dataset.kind === 'feed') {
      input.dataset.field === 'name' ? renameFeed(id, input.value) : renameFeedUrl(id, input.value, input);
    } else {
      input.dataset.field === 'name' ? renameYtChannelName(id, input.value) : renameYtChannelUrl(id, input.value, input);
    }
  });
  document.addEventListener('click', ev => {
    const btn = ev.target.closest('.s-feed-item [data-act]');
    if (!btn) return;
    const row = btn.closest('.s-feed-item'), id = row.dataset.id;
    if (btn.dataset.act !== 'delete') return;
    row.dataset.kind === 'feed' ? deleteFeed(id) : deleteYtChannel(id);
  });
  $('feedList').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-feed-url]');
    if (btn) selectFeed(btn.dataset.feedUrl || null);
  });
  $('readLaterBtn')?.addEventListener('click', () => {
    if (!S.showReadLater) return;
    S.activeSpecialView = S.activeSpecialView === 'readLater' ? null : 'readLater';
    S.activeCategory = null;
    renderSidebar();
    renderArticles();
  });
  let _pP = undefined, _pA = undefined; // undefined = not previewing
  const pg = $('presetGrid');
  pg.addEventListener('mouseover', ev => {
    const card = ev.target.closest('.preset-card[data-preset]');
    if (!card) return;
    if (_pP === undefined) { _pP = S.preset; _pA = S.customAccent; }
    S.preset = card.dataset.preset; S.customAccent = null;
    Theme.apply();
    pg.querySelectorAll('.preset-card').forEach(c => c.classList.toggle('active', c.dataset.preset === S.preset));
  });
  pg.addEventListener('mouseleave', () => {
    if (_pP === undefined) return;
    S.preset = _pP; S.customAccent = _pA; _pP = _pA = undefined;
    Theme.apply();
    pg.querySelectorAll('.preset-card').forEach(c => c.classList.toggle('active', c.dataset.preset === S.preset));
  });
  pg.addEventListener('click', ev => {
    const card = ev.target.closest('.preset-card[data-preset]');
    if (!card) return;
    _pP = _pA = undefined;
    setPreset(card.dataset.preset);
  });
  let _pC = undefined;
  const sr = $('swatchRow');
  sr.addEventListener('mouseover', ev => {
    const sw = ev.target.closest('.swatch[data-color]');
    if (!sw) return;
    if (_pC === undefined) _pC = S.customAccent;
    S.customAccent = sw.dataset.color;
    Theme.apply();
    sr.querySelectorAll('.swatch').forEach(s => s.classList.toggle('active', s.dataset.color === S.customAccent));
  });
  sr.addEventListener('mouseleave', () => {
    if (_pC === undefined) return;
    S.customAccent = _pC; _pC = undefined;
    Theme.apply();
    sr.querySelectorAll('.swatch').forEach(s => s.classList.toggle('active', s.dataset.color === S.customAccent));
  });
  sr.addEventListener('click', ev => {
    const sw = ev.target.closest('.swatch[data-color]');
    if (!sw) return;
    _pC = undefined;
    setAccent(sw.dataset.color);
  });
  const _vBtn = $('viewBtn'), _vPanel = $('viewPanel');
  _vPanel.classList.add('nav-widget-popup');
  setupHoverTapPopup(_vBtn, _vPanel, 'open', { toggleOnClick: true, hoverOpen: true, pinOnMouseClick: true, keepOpenOnInteract: true, hoverCloseDelay: 400 });
  _vPanel.addEventListener('click', ev => {
    const btn = ev.target.closest('.v-layout-btn[data-layout]');
    if (btn) {
      setLayout(btn.dataset.layout);
    }
  });
  _vPanel.addEventListener('change', ev => {
    const input = ev.target.closest('[data-setting]');
    if (!input || !(input.dataset.setting in S)) return;
    S[input.dataset.setting] = input.type === 'checkbox' ? input.checked : input.value;
    saveSettings();
    renderSidebar();
    renderArticles({ resetFlip: input.dataset.setting === 'flipFrontCover' });
  });
  window.addEventListener('popstate', () => {
    if (history.state?.flux === 'article') {
      if (activeArticleMode) return;
      const articleId = history.state.articleId;
      if (articleId && articleMap[articleId]) openArticle(articleId);
      return;
    }
    if (pendingArticleSwipeClose) return;
    closeArticleView(true);
  });
  const _spPage = $('settingsPage');
  const openSettingsPage = () => {
    activeNavWidget?.close();
    closeMobileFeedPanel();
    Theme._syncUI();
    renderSFeeds(); renderSYtChannels();
    const pv = $('ytPerVal'); if (pv) pv.textContent = S.ytPerChannel || 3;
    const mv = $('ytMaxVal'); if (mv) mv.textContent = S.ytMaxChannels || 5;
    const cv = $('ytColsVal'); if (cv) cv.textContent = S.ytColumns || 3;
    const rv = $('ytRowsVal'); if (rv) rv.textContent = S.ytRows || 1;
    const amc = $('articleMoreColsVal'); if (amc) amc.textContent = S.articleMoreColumns || 3;
    const amr = $('articleMoreRowsVal'); if (amr) amr.textContent = S.articleMoreRows || 1;
    _spPage.classList.add('open');
  };
  $('settingsBtn').addEventListener('click', openSettingsPage);
  $('spClose').addEventListener('click', () => _spPage.classList.remove('open'));
  $('spNav').addEventListener('click', ev => {
    const item = ev.target.closest('.sp-nav-item[data-sp]');
    if (!item) return;
    document.querySelectorAll('.sp-nav-item').forEach(b => b.classList.remove('active'));
    item.classList.add('active');
    document.querySelectorAll('.sp-section').forEach(s => s.classList.remove('active'));
    $('sp-' + item.dataset.sp).classList.add('active');
  });
  _spPage.addEventListener('click', ev => {
    const readerBtn = ev.target.closest('.reader-mode-btn[data-reader-mode]');
    if (!readerBtn) return;
    S.readerMode = readerBtn.dataset.readerMode;
    saveSettings();
    Theme._syncUI();
  });
  _spPage.addEventListener('change', ev => {
    const input = ev.target.closest('[data-setting]');
    if (!input || !(input.dataset.setting in S)) return;
    S[input.dataset.setting] = input.type === 'checkbox' ? input.checked : input.value;
    saveSettings();
    if (input.dataset.setting === 'showYoutube') injectYtSidebar();
    if (input.dataset.setting === 'showReadLater' && !S.showReadLater && S.activeSpecialView === 'readLater') {
      S.activeSpecialView = null;
      renderSidebar();
      renderArticles();
    }
    if (input.dataset.setting === 'showSpeech' && !S.showSpeech) stopArticleSpeech();
    syncWidgets();
  });
  $('overlay').onclick = () => { closeAddModal(); closeAddYtModal(); };
  $('suggestions').addEventListener('click', ev => {
    const chip = ev.target.closest('.chip[data-url]');
    if (!chip) return;
    selectFeedCandidate(chip.dataset.url, chip.dataset.label, chip);
  });
  $('feedChoiceList').addEventListener('click', ev => {
    const choice = ev.target.closest('.feed-choice[data-url]');
    if (!choice) return;
    selectFeedCandidate(choice.dataset.url, choice.dataset.name, choice);
  });
  $('addModal').querySelector('.feed-add-tabs').addEventListener('click', ev => {
    const tab = ev.target.closest('.feed-add-tab[data-feed-tab]');
    if (tab) setFeedAddTab(tab.dataset.feedTab);
  });
  $('addFeedBtn').onclick = openAddModal;
  $('cancelAdd').onclick = closeAddModal;
  $('searchFeedBtn').onclick = searchFeeds;
  $('confirmAdd').onclick = addSelectedFeed;
  $('feedUrl').addEventListener('input', clearFeedSelection);
  $('feedUrl').addEventListener('keydown', ev => { if (ev.key === 'Enter') searchFeeds(); });
  const updateYtPer = delta => {
    S.ytPerChannel = Math.max(1, Math.min(10, (S.ytPerChannel || 3) + delta));
    $('ytPerVal').textContent = S.ytPerChannel;
    saveSettings(); injectYtSidebar();
  };
  $('ytPerMinus').onclick = () => updateYtPer(-1);
  $('ytPerPlus').onclick  = () => updateYtPer(+1);
  const updateYtMax = delta => {
    S.ytMaxChannels = Math.max(1, Math.min(10, (S.ytMaxChannels || 5) + delta));
    $('ytMaxVal').textContent = S.ytMaxChannels;
    saveSettings(); injectYtSidebar();
  };
  $('ytMaxMinus').onclick = () => updateYtMax(-1);
  $('ytMaxPlus').onclick  = () => updateYtMax(+1);
  const updateYtGrid = (key, valId, delta) => {
    S[key] = clampInt((S[key] || 1) + delta, 1, 4, key === 'ytColumns' ? 3 : 1);
    $(valId).textContent = S[key];
    saveSettings(); injectYtSidebar();
  };
  $('ytColsMinus').onclick = () => updateYtGrid('ytColumns', 'ytColsVal', -1);
  $('ytColsPlus').onclick  = () => updateYtGrid('ytColumns', 'ytColsVal', +1);
  $('ytRowsMinus').onclick = () => updateYtGrid('ytRows', 'ytRowsVal', -1);
  $('ytRowsPlus').onclick  = () => updateYtGrid('ytRows', 'ytRowsVal', +1);
  const updateArticleMoreGrid = (key, valId, delta) => {
    S[key] = clampInt((S[key] || 1) + delta, 1, 4, key === 'articleMoreColumns' ? 3 : 1);
    $(valId).textContent = S[key];
    saveSettings();
  };
  $('articleMoreColsMinus').onclick = () => updateArticleMoreGrid('articleMoreColumns', 'articleMoreColsVal', -1);
  $('articleMoreColsPlus').onclick  = () => updateArticleMoreGrid('articleMoreColumns', 'articleMoreColsVal', +1);
  $('articleMoreRowsMinus').onclick = () => updateArticleMoreGrid('articleMoreRows', 'articleMoreRowsVal', -1);
  $('articleMoreRowsPlus').onclick  = () => updateArticleMoreGrid('articleMoreRows', 'articleMoreRowsVal', +1);
  $('addYtBtn').onclick = openAddYtModal;
  $('cancelYt').onclick = closeAddYtModal;
  $('confirmYt').onclick = submitAddYt;
  $('ytChannelInput').addEventListener('keydown', ev => { if (ev.key === 'Enter') submitAddYt(); });
  $('ytChoiceList').addEventListener('click', ev => {
    const choice = ev.target.closest('.yt-choice[data-id]');
    if (!choice) return;
    $('ytChannelInput').value = choice.dataset.id;
    submitAddYt(choice.dataset.id);
  });
  $('modeBar').addEventListener('click', ev => {
    const b = ev.target.closest('.mode-btn');
    if (b) { S.theme = b.dataset.mode; saveSettings(); Theme.apply(); buildSettingsUI(); }
  });
  $('fontSlider').addEventListener('input', ev => {
    S.fontSize = +ev.target.value;
    document.documentElement.style.setProperty('--font-size-base', S.fontSize + 'px');
  });
  $('fontSlider').addEventListener('change', saveSettings);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (S.theme === 'auto') { Theme.apply(); buildSettingsUI(); }
  });
  $('configSaveBtn').onclick = () => Config.save();
  $('configLoadBtn').onclick = () => Config.load();
}
function syncWidgets() {
  Theme._syncUI();
  S.showWeather ? loadWeather() : clearWidget('navWeather');
  S.showF1 ? loadF1() : clearWidget('navF1');
}
function clearWidget(id) {
  const el = $(id);
  if (!el) return;
  if (el._fluxPopupCleanup) el._fluxPopupCleanup();
  el.innerHTML = id === 'navF1' ? '<span class="f1-badge">F1</span>' : '';
  el.style.display = 'none';
}
const WX_ICONS = {
  0: ['clear-day','clear-night'],
  1: ['partly-cloudy-day','partly-cloudy-night'],
  2: ['partly-cloudy-day','partly-cloudy-night'],
  3: ['overcast-day','overcast-night'],
  45:['fog-day','fog-night'], 48:['fog-day','fog-night'],
  51:['partly-cloudy-day-drizzle','partly-cloudy-night-drizzle'],
  53:['drizzle','drizzle'], 55:['rain','rain'],
  61:['partly-cloudy-day-rain','partly-cloudy-night-rain'],
  63:['rain','rain'], 65:['rain','rain'],
  71:['partly-cloudy-day-snow','partly-cloudy-night-snow'],
  73:['snow','snow'], 75:['snow','snow'],
  80:['partly-cloudy-day-rain','partly-cloudy-night-rain'],
  81:['rain','rain'], 82:['thunderstorms-rain','thunderstorms-rain'],
  95:['thunderstorms-day-rain','thunderstorms-night-rain'],
  96:['thunderstorms-rain','thunderstorms-rain'],
  99:['thunderstorms-rain','thunderstorms-rain']
};
let WX_ICON_MASK_ID = 0;
function wxFluxIcon(name, size) {
  const cloud = 'var(--wx-cloud)';
  const sun = '#f59e0b';
  const moon = 'var(--wx-moon)';
  const rain = 'var(--wx-rain)';
  const snow = 'var(--wx-snow)';
  const bolt = '#facc15';
  const mist = 'var(--wx-mist)';
  const isNight = name.includes('night');
  const hasCloud = name.includes('cloud') || name.includes('overcast') || name.includes('rain') || name.includes('drizzle') || name.includes('snow') || name.includes('thunderstorms') || name.includes('fog');
  const isRaindrop = name === 'raindrop';
  const weather = name.includes('thunderstorms') ? 'storm'
    : name.includes('snow') ? 'snow'
    : !isRaindrop && (name.includes('rain') || name.includes('drizzle')) ? 'rain'
    : name.includes('fog') ? 'fog'
    : '';
  const sunGlyph = (cx = 32, cy = 32, r = 9, color = sun, width = 4) => {
    const inner = r + 4;
    const outer = r + 9;
    const d1 = Math.round((r + 4) * .7);
    const d2 = Math.round((r + 9) * .7);
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${width}"/><path d="M${cx} ${cy - outer}v${outer - inner}M${cx} ${cy + inner}v${outer - inner}M${cx - outer} ${cy}h${outer - inner}M${cx + inner} ${cy}h${outer - inner}M${cx - d2} ${cy - d2}l${d2 - d1} ${d2 - d1}M${cx + d1} ${cy + d1}l${d2 - d1} ${d2 - d1}M${cx + d2} ${cy - d2}l-${d2 - d1} ${d2 - d1}M${cx - d1} ${cy + d1}l-${d2 - d1} ${d2 - d1}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
  };
  const sunIcon = (cx = 32, cy = 32, r = 9) => sunGlyph(cx, cy, r);
  const moonIcon = (cx = 32, cy = 32, r = 18) =>
    `<path d="M${cx + r * .64} ${cy + r * .44}A${r} ${r} 0 1 1 ${cx + r * .12} ${cy - r * .94}A${r * .78} ${r * .78} 0 1 0 ${cx + r * .64} ${cy + r * .44}z" fill="${moon}"/>`;
  const cloudPath = 'M19 44h26a11 11 0 0 0 1-22 16 16 0 0 0-30-3 12 12 0 0 0 3 25z';
  const compactCloudPath = 'M19 42h27a10 10 0 0 0 0-20 15 15 0 0 0-28-3 12 12 0 0 0 1 23z';
  const drawCloud = path => `<path d="${path}" fill="none" stroke="${cloud}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  const cloudIcon = drawCloud(cloudPath);
  let body = '';
  if (name === 'raindrop') {
    body = size <= 14
      ? `<path d="M32 14C25 25 21 34 21 41c0 7 5 12 11 12s11-5 11-12c0-7-4-16-11-27z" fill="${rain}"/>`
      : `<path d="M32 9C22 23 17 33 17 42c0 9 6 15 15 15s15-6 15-15c0-9-5-19-15-33z" fill="${rain}"/>`;
  } else if (name === 'uv-index') {
    body = `<circle cx="32" cy="32" r="15" fill="${sun}"/><path d="M32 7v6M32 51v6M7 32h6M51 32h6M14 14l4 4M46 46l4 4M50 14l-4 4M18 46l-4 4" stroke="${sun}" stroke-width="4" stroke-linecap="round"/>`;
  } else if (name === 'wind') {
    body = `<path d="M10 23h30a7 7 0 1 0-7-7M8 34h45M14 45h28a7 7 0 1 1-7 7" fill="none" stroke="${cloud}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (name === 'sunset') {
    body = `<path d="M12 43h40M20 36a12 12 0 0 1 24 0" fill="none" stroke="${sun}" stroke-width="5" stroke-linecap="round"/><path d="M32 10v10M23 19l4 4M41 19l-4 4" stroke="${sun}" stroke-width="4" stroke-linecap="round"/>`;
  } else if (name.includes('clear')) {
    body = isNight ? moonIcon() : sunIcon();
  } else if (name.includes('partly-cloudy')) {
    const maskId = `wx-cloud-mask-${++WX_ICON_MASK_ID}`;
    const luminary = isNight ? moonIcon(24, 20, 11) : sunIcon(19, 17, 7.5);
    const cloudMask = `<mask id="${maskId}" maskUnits="userSpaceOnUse" x="-4" y="-4" width="72" height="72"><rect x="-4" y="-4" width="72" height="72" fill="#fff"/><path d="${compactCloudPath}" fill="#000" stroke="#000" stroke-width="5" stroke-linejoin="round"/></mask>`;
    body = `<defs>${cloudMask}</defs><g mask="url(#${maskId})">${luminary}</g>${drawCloud(compactCloudPath)}`;
  } else if (hasCloud) {
    body = cloudIcon;
  } else {
    body = sunIcon();
  }
  if (weather === 'fog') {
    body += `<path d="M14 51h36M20 58h24" stroke="${mist}" stroke-width="4" stroke-linecap="round"/>`;
  }
  if (weather === 'rain') {
    body += `<path d="M23 50l-3 7M34 50l-3 7M45 50l-3 7" stroke="${rain}" stroke-width="5" stroke-linecap="round"/>`;
  }
  if (weather === 'snow') {
    body += `<path d="M23 53h.1M34 57h.1M45 53h.1" stroke="${snow}" stroke-width="7" stroke-linecap="round"/>`;
  }
  if (weather === 'storm') {
    body += `<path d="M33 47l-8 13h8l-3 9 11-16h-8l4-6z" fill="${bolt}"/><path d="M47 50l-3 7" stroke="${rain}" stroke-width="5" stroke-linecap="round"/>`;
  }
  // Center the visible weather glyph, including precipitation, in a shared frame.
  const offsetY = name === 'sunset' ? 6
    : name.includes('partly-cloudy') ? 8
    : weather === 'storm' ? -8
    : weather === 'rain' || weather === 'snow' || weather === 'fog' ? -3
    : hasCloud ? 3 : 0;
  const viewBox = isRaindrop || name === 'wind' || name === 'uv-index' ? '0 0 64 64' : '-4 -4 72 72';
  return `<svg class="wx-icon" width="${size}" height="${size}" viewBox="${viewBox}" fill="none" style="display:block;flex-shrink:0" aria-hidden="true"><g transform="translate(0 ${offsetY})">${body}</g></svg>`;
}
function wxMetaIcon(name) {
  const svg = wxFluxIcon(name, 14);
  // Keep each original shape proportional; the drop's narrower silhouette is intentional.
  if (name === 'raindrop') return svg.replace('translate(0 3)', 'translate(-10.56 -12.55) scale(1.33)');
  if (name === 'wind') return svg.replace('translate(0 0)', 'translate(1.5 -2)');
  return svg;
}
function wxIconName(code, isDay) {
  const pair = WX_ICONS[code] || ['not-available','not-available'];
  return pair[isDay ? 0 : 1];
}
const WX_LABELS = {
  0:'Derült',1:'Enyhén felhős',2:'Változékony',3:'Borult',
  45:'Köd',48:'Zúzmarás köd',
  51:'Szitálás',53:'Szitálás',55:'Erős szitálás',
  61:'Eső',63:'Eső',65:'Erős eső',
  71:'Hószállingózás',73:'Havazás',75:'Erős havazás',
  80:'Zápor',81:'Erős zápor',82:'Viharos zápor',
  95:'Zivatar',96:'Zivatar jégesővel',99:'Zivatar jégesővel'
};
function wxRoundedPrecip(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n / 5) * 5)) : 0;
}
function wxForecastIcon(code, isDay, chance) {
  const current = wxIconName(code, isDay);
  if (['snow', 'thunderstorms'].some(type => current.includes(type))) return current;
  if (wxRoundedPrecip(chance) > 0) return 'rain';
  return /rain|drizzle/.test(current) ? (isDay ? 'overcast-day' : 'overcast-night') : current;
}
function wxTemperatureColor(value) {
  const stops = [[-15,[49,91,208]],[0,[60,172,230]],[10,[71,197,199]],[20,[115,201,142]],[25,[239,208,89]],[30,[243,154,71]],[40,[221,74,72]]];
  const t = Number(value);
  if (!Number.isFinite(t)) return 'rgb(71, 197, 199)';
  const high = stops.findIndex(stop => stop[0] >= t);
  if (high <= 0) return `rgb(${stops[high < 0 ? stops.length - 1 : 0][1].join(', ')})`;
  const a = stops[high-1], b = stops[high], f = (t-a[0])/(b[0]-a[0]);
  return `rgb(${a[1].map((v,i)=>Math.round(v+(b[1][i]-v)*f)).join(', ')})`;
}
async function loadWxSummary(el) {
  let coords;
  try { coords = JSON.parse(localStorage.getItem('flux_wx_coords') || 'null'); } catch (_) {}
  const lat = Number(coords?.lat ?? 47.4979), lon = Number(coords?.lon ?? 19.0402);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const latKey = lat.toFixed(2), lonKey = lon.toFixed(2);
  const cacheKey = `flux_wx_summary_${latKey}_${lonKey}`;
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
    if (cached?.text && Date.now() - cached.ts < 1800000) { el.textContent = cached.text; return; }
  } catch (_) {}
  try {
    const response = await fetch(`/api/weather-summary?lat=${latKey}&lon=${lonKey}`);
    if (!response.ok) return;
    const data = await response.json();
    if (typeof data.text !== 'string' || !data.text.trim()) return;
    el.textContent = data.text;
    try { localStorage.setItem(cacheKey, JSON.stringify({text: data.text, ts: Date.now()})); } catch (_) {}
  } catch (_) {}
}
async function loadWeather() {
  const el = document.getElementById('navWeather');
  if (!el) return;
  if (!S.showWeather) { clearWidget('navWeather'); return; }
  el.style.display = '';
  const WX_TTL = 30 * 60 * 1000; // 30 perc
  async function renderWx(w) {
    if (!S.showWeather) return;
    const label = WX_LABELS[w.code] || '';
    const feels = w.feels    !== undefined ? w.feels    : '–';
    const humid = w.humidity !== undefined ? w.humidity : '–';
    const wind  = w.wind     !== undefined ? w.wind     : '–';
    const h = new Date().getHours();
    const isDay = h >= 6 && h < 21;
    const sunsetHourRx = w.sunsetTime ? parseInt(w.sunsetTime) : -1;
    const hourSlots  = (w.hours || []).slice(1, 7).map(hr => ({
      ...hr, isSunset: parseInt(hr.time) === sunsetHourRx
    }));
    const ic = (name, size) => wxFluxIcon(name, size);
    const mainSvg = ic(wxIconName(w.code, isDay), 44);
    const navSvg  = ic(wxIconName(w.code, isDay), 22);
    const hourlyHtml = hourSlots.map(hr => {
      const hrIsDay = parseInt(hr.time) >= 6 && parseInt(hr.time) < 21;
      const chance = wxRoundedPrecip(hr.precip);
      const rainHint = chance > 0 ? `<span class="wx-hour-rain">${chance}%</span>` : '<span class="wx-hour-rain"></span>';
      const hourIcon = wxForecastIcon(hr.code, hrIsDay, chance);
      if (hr.isSunset) {
        return `<div class="wx-hour">
          <span class="wx-hour-time" style="color:var(--ac);font-weight:600">${w.sunsetTime}</span>
          <div class="wx-hour-icon">${ic('sunset', 24)}</div>
          <span class="wx-hour-temp">${hr.temp}°</span>
          ${rainHint}
        </div>`;
      }
      return `<div class="wx-hour">
        <span class="wx-hour-time">${hr.time || ''}</span>
        <div class="wx-hour-icon">${ic(hourIcon, 24)}</div>
        <span class="wx-hour-temp">${hr.temp}°</span>
        ${rainHint}
      </div>`;
    }).join('');
    el.innerHTML = `
      <div class="nav-weather-icon">${navSvg}</div>
      <span class="nav-weather-temp">${w.temp}°</span>
      <div class="wx-popup nav-widget-popup" id="wxPopup">
        <div class="wx-top">
          <div class="wx-left">
            <div class="wx-current"><div class="wx-big-temp">${w.temp}°</div><div class="wx-big-icon">${mainSvg}</div></div>
            <div class="wx-condition">${label}</div>
          </div>
          <div class="wx-summary"></div>
        </div>
        <div class="wx-bottom-row">
          <div class="wx-meta">
            ${wxRoundedPrecip(w.precip0) > 0 ? `<span class="wx-meta-rain">${wxMetaIcon('raindrop')}<span>${wxRoundedPrecip(w.precip0)}%</span></span>` : ''}
            <span>${wxMetaIcon('uv-index')}UV ${w.uv}</span>
            <span>${wxMetaIcon('wind')}${wind} km/h</span>
          </div>
          <div class="wx-minmax"><span>↓${w.tmin}°</span>&nbsp; <span>↑${w.tmax}°</span></div>
        </div>
        <div class="wx-hourly">${hourlyHtml}</div>
        <div class="wx-forecast">${(w.days || []).map((day, i, days) => {
          const low = Math.min(...days.map(d => d.tmin));
          const high = Math.max(...days.map(d => d.tmax));
          const span = Math.max(1, high - low);
          const start = Math.max(0, Math.min(100, (day.tmin - low) / span * 100));
          const width = Math.max(2, Math.min(100 - start, (day.tmax - day.tmin) / span * 100));
          const chance = wxRoundedPrecip(day.precip);
          const dailyIcon = wxForecastIcon(day.code, true, chance);
          const HU = ['Vasárnap','Hétfő','Kedd','Szerda','Csütörtök','Péntek','Szombat'];
          return `<div class="wx-frow">
            <span class="wx-fday">${i === 0 ? 'Holnap' : HU[day.dow]}</span>
            <span class="wx-ficon">${ic(dailyIcon, 20)}</span>
            <span class="wx-fcond">${WX_LABELS[day.code] || ''}</span>
            <span class="wx-frain">${chance > 0 ? `${chance}%` : ''}</span>
            <span class="wx-ftemp-min">${day.tmin}°</span>
            <span class="wx-range" aria-hidden="true"><span style="left:${start}%;width:${width}%;background:linear-gradient(90deg,${wxTemperatureColor(day.tmin)},${wxTemperatureColor(day.tmax)})"></span></span>
            <span class="wx-ftemp-max">${day.tmax}°</span>
          </div>`;
        }).join('')}</div>
      </div>`;
    el.title = '';
    const popup = el.querySelector('#wxPopup');
    setupHoverTapPopup(el, popup, 'wx-open');
    loadWxSummary(popup.querySelector('.wx-summary'));
  }
  try {
    const cached = JSON.parse(localStorage.getItem('flux_wx') || 'null');
    const fresh = cached && Date.now() - cached.ts < WX_TTL && cached.uv !== undefined && cached.hours && cached.hours.length && cached.hours[0]?.precip !== undefined && cached.days && cached.days.length && cached.sunsetTime;
    const newFormat = fresh && !String(cached.hours[0]?.time || '').includes(':');
    if (fresh && newFormat) { renderWx(cached); return; }
  } catch(e) {}
  try {
    let lat, lon;
    const cachedCoords = JSON.parse(localStorage.getItem('flux_wx_coords') || 'null');
    if (cachedCoords) {
      lat = cachedCoords.lat; lon = cachedCoords.lon;
    } else {
      try {
        const pos = await new Promise((res, rej) =>
          navigator.geolocation.getCurrentPosition(res, rej, { timeout: 6000 })
        );
        lat = pos.coords.latitude; lon = pos.coords.longitude;
        localStorage.setItem('flux_wx_coords', JSON.stringify({ lat, lon }));
      } catch(e) {
        lat = 47.4979; lon = 19.0402;
      }
    }
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,weathercode,apparent_temperature,relative_humidity_2m,wind_speed_10m,uv_index` +
      `&hourly=temperature_2m,weathercode,precipitation_probability` +
      `&daily=temperature_2m_max,temperature_2m_min,weathercode,precipitation_probability_max,sunset` +
      `&timezone=auto&forecast_days=7`;
    const d = await fetchT(url, {}, 10000).then(r => r.json());
    const sunsetStr  = d.daily.sunset?.[0] || '';          // "2026-04-02T19:43"
    const sunsetTime = sunsetStr.slice(11, 16);             // "19:43"
    const sunsetHour = sunsetTime ? parseInt(sunsetTime)  : -1;
    const nowH = new Date().getHours();
    const hours = [];
    for (let i = 0; i < 7; i++) {
      const hi = nowH + i;
      if (hi < (d.hourly.time || []).length) {
        const hourOfDay = hi % 24;
        hours.push({
          time:     String(hourOfDay),
          temp:     Math.round(d.hourly.temperature_2m[hi]),
          code:     d.hourly.weathercode[hi],
          precip:   d.hourly.precipitation_probability?.[hi] ?? 0,
          isSunset: hourOfDay === sunsetHour
        });
      }
    }
    const w = {
      temp:     Math.round(d.current.temperature_2m),
      feels:    Math.round(d.current.apparent_temperature),
      humidity: d.current.relative_humidity_2m,
      wind:     Math.round(d.current.wind_speed_10m),
      code:     d.current.weathercode,
      uv:       Math.round(d.current.uv_index ?? 0),
      precip0:  d.daily.precipitation_probability_max?.[0] ?? 0,
      tmax:     Math.round(d.daily.temperature_2m_max[0]),
      tmin:     Math.round(d.daily.temperature_2m_min[0]),
      sunsetTime,
      hours,
      days: [1,2,3,4,5].map(i => ({
        dow:    new Date((d.daily.time[i] || '') + 'T12:00:00').getDay(),
        code:   d.daily.weathercode[i],
        tmax:   Math.round(d.daily.temperature_2m_max[i]),
        tmin:   Math.round(d.daily.temperature_2m_min[i]),
        precip: d.daily.precipitation_probability_max?.[i] ?? 0
      })).filter(x => !isNaN(x.tmax)),
      ts:       Date.now()
    };
    localStorage.setItem('flux_wx', JSON.stringify(w));
    renderWx(w);
  } catch(e) {
    try {
      const stale = JSON.parse(localStorage.getItem('flux_wx') || 'null');
      if (stale && stale.temp !== undefined) renderWx(stale);
    } catch(e2) {}
  }
}
function extractYtChannelId(input) {
  input = input.trim();
  if (!input) return null;
  input = input.replace(/\/+$/, '');
  if (/^UC[A-Za-z0-9_\-]{22}$/.test(input)) return { type: 'id', value: input };
  if (/^\@([A-Za-z0-9._\-]+)$/.test(input)) return { type: 'handle', value: input.slice(1) };
  let parsedUrl = null;
  try {
    const urlish = /^[a-z]+:\/\//i.test(input) ? input : `https://${input}`;
    parsedUrl = new URL(urlish);
  } catch(e) {}
  if (parsedUrl) {
    const host = parsedUrl.hostname.replace(/^www\./, '').replace(/^m\./, '');
    const path = parsedUrl.pathname.replace(/\/+$/, '');
    const videoId = parsedUrl.searchParams.get('v');
    if ((host === 'youtube.com' || host === 'youtu.be') && (videoId || host === 'youtu.be')) {
      return { type: 'video', value: videoId || path.replace(/^\//, '') };
    }
    if (host === 'youtube.com') {
      const m1 = path.match(/^\/channel\/(UC[A-Za-z0-9_\-]{22})$/);
      if (m1) return { type: 'id', value: m1[1] };
      const m2 = path.match(/^\/@([A-Za-z0-9._\-]+)$/);
      if (m2) return { type: 'handle', value: m2[1] };
      const m3 = path.match(/^\/user\/([A-Za-z0-9._\-]+)$/);
      if (m3) return { type: 'user', value: m3[1] };
      return { type: 'url', value: `${parsedUrl.origin}${path}` };
    }
  }
  const m1 = input.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_\-]{22})/);
  if (m1) return { type: 'id', value: m1[1] };
  const m2 = input.match(/(?:youtube\.com\/)?\@([A-Za-z0-9._\-]+)/);
  if (m2) return { type: 'handle', value: m2[1] };
  const m3 = input.match(/youtube\.com\/user\/([A-Za-z0-9._\-]+)/);
  if (m3) return { type: 'user', value: m3[1] };
  return null;
}
async function fetchJsonThroughProxies(url) {
  const text = await firstResult(proxyTextAttempts(url), Boolean);
  try { return text ? JSON.parse(text) : null; } catch(e) { return null; }
}
async function resolveYtVideoToChannel(videoId) {
  if (!videoId) return null;
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const sources = [
    `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`,
    `https://noembed.com/embed?url=${encodeURIComponent(videoUrl)}`
  ];
  for (const src of sources) {
    const data = await fetchJsonThroughProxies(src).catch(() => null);
    const authorUrl = data?.author_url || '';
    const authorName = data?.author_name || '';
    if (!authorUrl) continue;
    const parsed = extractYtChannelId(authorUrl);
    if (!parsed) continue;
    const resolved = await resolveYtInputToChannel(parsed).catch(() => null);
    if (resolved) return { ...resolved, name: authorName || resolved.id };
  }
  return null;
}
async function fetchYtPage(pageUrl) {
  return firstResult(proxyTextAttempts(pageUrl), Boolean);
}
function extractChannelIdFromHtml(html) {
  if (!html) return null;
  return firstMatch(html, [
    /window\['ytCommand'\]\s*=\s*\{[\s\S]*?"browseEndpoint":\{"browseId":"(UC[A-Za-z0-9_\-]{22})"/,
    /"vanityChannelUrl":"[^"]+","externalId":"(UC[A-Za-z0-9_\-]{22})"/,
    /"rssUrl":"https:\\\/\\\/www\.youtube\.com\\\/feeds\\\/videos\.xml\?channel_id=(UC[A-Za-z0-9_\-]{22})"/,
    /"externalId":"(UC[A-Za-z0-9_\-]{22})"/,
    /<link[^>]+rel="alternate"[^>]+type="application\/rss\+xml"[^>]+href="https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?channel_id=(UC[A-Za-z0-9_\-]{22})"/i,
    /<meta[^>]+itemprop="identifier"[^>]+content="(UC[A-Za-z0-9_\-]{22})"/i,
    /"channelId":"(UC[A-Za-z0-9_\-]{22})"/,
    /"browseId":"(UC[A-Za-z0-9_\-]{22})"/,
    /\/channel\/(UC[A-Za-z0-9_\-]{22})"/,
    /channel_id=(UC[A-Za-z0-9_\-]{22})/
  ]);
}
function firstMatch(text, patterns, group = 1) {
  for (const pattern of patterns) {
    const m = text.match(pattern);
    if (m?.[group]) return m[group];
  }
  return null;
}
async function resolveYtHandle(handle) {
  const html = await fetchYtPage(`https://www.youtube.com/@${handle}`);
  return extractChannelIdFromHtml(html);
}
async function resolveYtChannelUrl(url) {
  const html = await fetchYtPage(url);
  return extractChannelIdFromHtml(html);
}
async function resolveYtInputToChannel(parsed) {
  if (!parsed) return null;
  if (parsed.type === 'id') return { id: parsed.value, idType: 'id' };
  if (parsed.type === 'handle') {
    const id = await resolveYtHandle(parsed.value).catch(() => null);
    return id ? { id, idType: 'id' } : null;
  }
  if (parsed.type === 'user') {
    const id = await resolveYtChannelUrl(`https://www.youtube.com/user/${parsed.value}`).catch(() => null);
    return id ? { id, idType: 'id' } : { id: parsed.value, idType: 'user' };
  }
  if (parsed.type === 'url') {
    const id = await resolveYtChannelUrl(parsed.value).catch(() => null);
    return id ? { id, idType: 'id' } : null;
  }
  if (parsed.type === 'video') {
    return resolveYtVideoToChannel(parsed.value);
  }
  return null;
}
async function fetchYtLookup(input, fresh = false) {
  const suffix = fresh ? '&fresh=1' : '';
  const response = await fetchT(YOUTUBE_API + encodeURIComponent(input) + suffix, { cache: 'no-store' }, 15000);
  if (!response.ok) return null;
  const data = await response.json();
  if (Array.isArray(data?.results)) {
    return {
      results: data.results.map(r => ({
        id: r.id,
        idType: 'id',
        name: normalizeText(r.name || r.id),
        handle: normalizeText(r.handle || '')
      })).filter(r => r.id && r.name)
    };
  }
  if (!data?.id) return null;
  return {
    id: data.id,
    idType: 'id',
    name: normalizeText(data.name || data.channelName || data.id),
    videos: Array.isArray(data.videos) ? data.videos.map(v => ({
      videoId: v.videoId,
      title: normalizeText(v.title || ''),
      date: new Date(v.date || Date.now()),
      thumb: v.thumb || (v.videoId ? `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg` : ''),
      channelName: normalizeText(v.channelName || data.name || data.channelName || data.id),
      channelId: data.id
    })).filter(v => v.videoId && v.title) : []
  };
}
function parseYtVideosFromHtml(html, fallbackChannelId, fallbackChannelName) {
  if (!html) return { videos: [], channelName: fallbackChannelName || fallbackChannelId };
  const channelName = normalizeText(firstMatch(html, [/"ownerChannelName":"([^"]+)"/, /"channelMetadataRenderer":\{"title":"([^"]+)"/]) || fallbackChannelName || fallbackChannelId);
  const seen = new Set();
  const videos = [];
  const patterns = [
    /"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,600}?"title":\{"runs":\[\{"text":"([^"]+)"/g,
    /"gridVideoRenderer":\{[\s\S]{0,1200}?"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,1200}?"title":\{"runs":\[\{"text":"([^"]+)"/g,
    /"richItemRenderer":\{[\s\S]{0,1600}?"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,1600}?"title":\{"runs":\[\{"text":"([^"]+)"/g
  ];
  for (const pattern of patterns) {
    let m;
    while ((m = pattern.exec(html)) && videos.length < 15) {
      const videoId = m[1];
      const title = m[2];
      if (!videoId || seen.has(videoId)) continue;
      seen.add(videoId);
      videos.push({
        videoId,
        title: normalizeText(title),
        date: new Date(),
        thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        channelName,
        channelId: fallbackChannelId
      });
    }
    if (videos.length) break;
  }
  return { videos, channelName };
}
async function fetchYtVideosFromChannelPage(url, channelId, channelName) {
  const html = await fetchYtPage(url);
  return parseYtVideosFromHtml(html, channelId, channelName);
}
async function fetchYtChannelVideos(ch, fresh = false) {
  const input = ch.idType === 'handle' ? `@${ch.id}` : ch.id;
  const data = await fetchYtLookup(input, fresh);
  if (!data?.id || !Array.isArray(data.videos)) throw new Error('youtube_channel_failed');
  return {
    ok: true,
    channelName: data.name || ch.name,
    videos: data.videos.map(video => ({ ...video, channelId: ch.id }))
  };
}
async function loadYouTube(bust = false) {
  const requestId = ++ytLoadRequestId;
  if (!S.ytChannels.length) {
    ytLoading = false;
    ytRefreshState = 'idle';
    ytVideos = [];
    S.layout === 'flip' && S.showYoutube ? injectYtSidebar() : removeYtSidebar();
    return;
  }
  let cached = null;
  try {
    cached = JSON.parse(localStorage.getItem('flux_yt_cache') || 'null');
    if (cached?.sig === ytCacheSignature() && cached.videos?.length && !ytVideos.length) {
      ytVideos = cached.videos.map(v => ({ ...v, date: new Date(v.date) }));
      ytVideos.forEach(v => { ytVideoMap[v.videoId] = v; });
    }
  } catch(e) {}
  ytLoading = true;
  ytRefreshState = 'loading';
  ytLoadProgress = 0;
  if (!ytActiveVideoId) injectYtSidebar();
  let completed = 0;
  const updateProgress = () => {
    document.querySelector('.yt-box-head')?.style.setProperty('--yt-progress', `${Math.round(ytLoadProgress * 100)}%`);
  };
  const progressTimer = setInterval(() => {
    if (requestId !== ytLoadRequestId) {
      clearInterval(progressTimer);
      return;
    }
    const completedFloor = completed / S.ytChannels.length;
    ytLoadProgress = Math.min(.92, Math.max(completedFloor, ytLoadProgress + .006));
    updateProgress();
  }, 90);
  const results = await Promise.all(
    S.ytChannels.map(async ch => {
      const result = await fetchYtChannelVideos(ch, bust).catch(() => ({ ok: false, videos: [], channelName: ch.name }));
      completed += 1;
      return result;
    })
  );
  clearInterval(progressTimer);
  if (requestId !== ytLoadRequestId) return;
  ytLoadProgress = 1;
  updateProgress();
  await new Promise(resolve => setTimeout(resolve, 180));
  if (requestId !== ytLoadRequestId) return;
  results.forEach((r, i) => {
    if (r.channelName && r.channelName !== S.ytChannels[i].id) S.ytChannels[i].name = r.channelName;
  });
  saveYtChannels();
  const cachedVideos = (cached && cached.sig === ytCacheSignature() && cached.videos?.length)
    ? cached.videos.map(v => ({ ...v, date: new Date(v.date) }))
    : [];
  const cachedByChannel = cachedVideos.reduce((groups, video) => {
    (groups[video.channelId] ||= []).push(video);
    return groups;
  }, {});
  const failed = results.filter(result => !result.ok).length;
  ytVideos = results.flatMap((result, index) => result.ok
    ? result.videos
    : (cachedByChannel[S.ytChannels[index].id] || [])
  ).sort((a, b) => b.date - a.date);
  ytVideos.forEach(v => { ytVideoMap[v.videoId] = v; });
  if (ytVideos.length) {
    try {
      localStorage.setItem('flux_yt_cache', JSON.stringify({
        ts: Date.now(),
        sig: ytCacheSignature(),
        videos: ytVideos
      }));
    } catch(e) {}
  }
  ytLoading = false;
  ytRefreshState = failed === results.length ? 'failed' : failed ? 'partial' : 'idle';
  ytLoadProgress = 0;
  if (!ytActiveVideoId) injectYtSidebar();
}
function ytAge(d) {
  if (!d || isNaN(d)) return '';
  const s = (Date.now() - d) / 1000;
  if (s < 3600) return `${Math.floor(s/60)}p`;
  if (s < 86400) return `${Math.floor(s/3600)}ó`;
  if (s < 604800) return `${Math.floor(s/86400)}n`;
  return d.toLocaleDateString('hu-HU', { month:'short', day:'numeric' });
}
function getYtSidebarGroups() {
  const n = S.ytPerChannel || 3;
  const maxChannels = clampInt(S.ytMaxChannels, 1, 10, 5);
  const byChannel = {};
  ytVideos.forEach(v => {
    if (!byChannel[v.channelId]) byChannel[v.channelId] = [];
    byChannel[v.channelId].push(v);
  });
  const groups = S.ytChannels.slice(0, maxChannels).map(ch => ({
    name: ch.name || ch.id,
    videos: (byChannel[ch.id] || []).slice(0, n)
  })).filter(g => g.videos.length);
  return groups;
}
function getYtSidebarVideos() {
  const videos = getYtSidebarGroups()
    .flatMap(g => g.videos.map(v => ({ ...v, displayChannelName: g.name })));
  return S.ytSortMode === 'time'
    ? videos.sort((a, b) => b.date - a.date)
    : videos;
}
function ytVideoById(videoId) {
  return getYtSidebarVideos().find(v => v.videoId === videoId) || ytVideos.find(v => v.videoId === videoId);
}
function buildYtSidebarHtml() {
  const videos = getYtSidebarVideos();
  if (!videos.length) {
    const message = !S.ytChannels.length
      ? 'Nincs hozzáadott YouTube-csatorna.'
      : ytLoading
        ? 'YouTube videók betöltése...'
        : 'Még nincs megjeleníthető videó. Ellenőrizd a csatornákat vagy frissíts újra.';
    return `<div class="yt-empty">${e(message)}</div>`;
  }
  const activeVideo = ytActiveVideoId ? ytVideoById(ytActiveVideoId) : null;
  if (activeVideo) {
    const channelName = activeVideo.displayChannelName || activeVideo.channelName || '';
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(activeVideo.videoId)}`;
    const origin = location.origin && location.origin !== 'null' ? `&origin=${encodeURIComponent(location.origin)}` : '';
    const embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(activeVideo.videoId)}?autoplay=1&playsinline=1&rel=0&enablejsapi=1&iv_load_policy=3${origin}`;
    return `<div class="yt-player-head">
      <div class="yt-player-copy">
        <div class="yt-player-label">LEJÁTSZÁS</div>
        <div class="yt-player-title">${e(activeVideo.title)}</div>
        <div class="yt-player-meta">${e(channelName)}${channelName ? ' · ' : ''}${ytAge(activeVideo.date)}</div>
      </div>
      <button class="yt-player-close" type="button" data-yt-close title="Videó bezárása">×</button>
    </div>
    <div class="yt-player-stage">
      <div class="yt-player-frame-wrap">
      <iframe class="yt-player-frame" src="${e(embedUrl)}" title="${e(activeVideo.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share" allowfullscreen></iframe>
        <div class="yt-mini-tools">
          <button class="yt-mini-tool yt-mini-drag" type="button" data-yt-drag title="Mini player mozgatása" aria-label="Mini player mozgatása">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/></svg>
          </button>
          <button class="yt-mini-tool" type="button" data-yt-size title="Mini player mérete" aria-label="Mini player mérete">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 15l6-6M11 9h4v4"/></svg>
          </button>
          <button class="yt-mini-tool" type="button" data-yt-collapse title="Mini player összecsukása" aria-label="Mini player összecsukása">
            <svg class="yt-collapse-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12h8M12 8l4 4-4 4"/></svg>
          </button>
          <button class="yt-mini-tool" type="button" data-yt-close title="Videó bezárása" aria-label="Videó bezárása">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
      </div>
    </div>
    <a class="yt-player-external" href="${e(watchUrl)}" target="flux-youtube">Megnyitás YouTube-on</a>`;
  }
  const isFlip = S.layout === 'flip';
  const cols = clampInt(S.ytColumns, 1, 4, 3);
  const rows = clampInt(S.ytRows, 1, 4, 1);
  const pages = [];
  if (isFlip) {
    let offset = 0;
    flipYoutubePatternPlan(videos.length).forEach(pattern => {
      const pageVideos = videos.slice(offset, offset + pattern.tiles.length);
      offset += pageVideos.length;
      pages.push({ videos: pageVideos, pattern });
    });
  } else {
    const pageSize = cols * rows;
    for (let i = 0; i < videos.length; i += pageSize) pages.push({ videos:videos.slice(i, i + pageSize) });
  }
  const cardHtml = (v, tile, size = '') => {
    const upgrade = /^[A-Za-z0-9_-]{11}$/.test(v.videoId || '');
    const large = size === 'large';
    const thumb = upgrade ? `https://i.ytimg.com/vi/${v.videoId}/${large ? 'maxresdefault' : 'sddefault'}.jpg` : v.thumb;
    const imageHandlers = upgrade
      ? ` data-yt-thumb-fallback="${e(v.thumb)}"${large ? '' : ` data-yt-thumb-secondary="https://i.ytimg.com/vi/${e(v.videoId)}/hqdefault.jpg"`} onload="if(this.naturalWidth<=120)ytThumbnailFallback(this)" onerror="ytThumbnailFallback(this)"`
      : ` onerror="this.parentNode.style.display='none'"`;
    return `
      <button class="yt-vcard" type="button" data-yt-video-id="${e(v.videoId)}"${size ? ` data-yt-tile-size="${size}" style="grid-column:${tile.column} / span ${tile.span};grid-row:${tile.row}"` : ''}>
        <div class="yt-vcard-thumb-wrap"><img class="yt-vcard-thumb" src="${e(thumb)}" alt="" loading="lazy"${imageHandlers}></div>
        <div class="yt-vcard-body">
          <div class="yt-vcard-title">${e(v.title)}</div>
          <div class="yt-vcard-meta"><span class="yt-vcard-channel">${e(v.displayChannelName || v.channelName || '')}</span> · ${ytAge(v.date)}</div>
        </div>
      </button>`;
  };
  const html = pages.map(page => {
    if (page.pattern) {
      const cards = page.videos.map((video, index) => {
        const tile = page.pattern.tiles[index];
        return cardHtml(video, tile, tile.size);
      }).join('');
      return `<div class="yt-page"><div class="yt-flip-grid" data-yt-pattern="${page.pattern.id}" style="grid-template-rows:${page.pattern.rowTracks}">${cards}</div></div>`;
    }
    const cards = page.videos.map(video => cardHtml(video)).join('');
    return `<div class="yt-page yt-cols-${cols}" style="--yt-cols:${cols};--yt-rows:${rows}">${cards}</div>`;
  }).join('');
  const pager = pages.length > 1 ? `<div class="yt-pager">
      <button class="yt-page-btn" type="button" data-dir="-1" title="Előző videók">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <button class="yt-page-btn" type="button" data-dir="1" title="Következő videók">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
      </button>
    </div>` : '';
  const sortByTime = S.ytSortMode === 'time';
  const sortLabel = sortByTime ? 'Időrend szerint' : 'Csatorna szerint';
  const refreshTitle = ytRefreshState === 'failed'
    ? 'A VIDEÓK NEM FRISSÜLTEK'
    : ytRefreshState === 'partial'
      ? 'A VIDEÓK RÉSZBEN FRISSÜLTEK'
      : 'LEGFRISSEBB VIDEÓK';
  return `<div class="yt-box-head${ytLoading ? ' is-loading' : ''}" style="--yt-progress:${Math.round(ytLoadProgress * 100)}%">
    <span class="yt-box-title">${ytLoading ? 'VIDEÓK FRISSÍTÉSE...' : refreshTitle}</span>
    <span class="yt-box-line"><span></span></span>
    <button class="yt-sort-toggle" type="button" data-yt-sort-toggle title="Rendezési mód váltása">
      <span class="yt-sort-label">${sortLabel}</span>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h11l-3-3"/><path d="M17 17H6l3 3"/></svg>
    </button>
  </div><div class="yt-scroll-row" data-flip-scroll-sync>${html}</div>${pager}`;
}
function ytThumbnailFallback(img) {
  const secondary = img.getAttribute('data-yt-thumb-secondary');
  if (secondary) {
    img.removeAttribute('data-yt-thumb-secondary');
    img.src = secondary;
    return;
  }
  const fallback = img.getAttribute('data-yt-thumb-fallback');
  img.onload = null;
  img.onerror = () => { img.parentNode.style.display = 'none'; };
  img.removeAttribute('data-yt-thumb-fallback');
  if (fallback) img.src = fallback;
  else img.parentNode.style.display = 'none';
}
function animateYtOpen(card, video) {
  ytActiveVideoId = video.videoId;
  injectYtSidebar();
  const player = document.querySelector('.yt-sidebar.yt-player-active');
  if (!player) return;
  player.classList.add('yt-player-fullscreen');
  const request = player.requestFullscreen || player.webkitRequestFullscreen;
  if (request) {
    try { Promise.resolve(request.call(player)).catch(() => {}); } catch(e) {}
  }
}
function closeYtPlayer() {
  const sidebar = document.querySelector('.yt-sidebar');
  if (document.fullscreenElement === sidebar) document.exitFullscreen?.().catch(() => {});
  destroyYtPlayer();
  ytActiveVideoId = null;
  if (!sidebar) {
    injectYtSidebar();
    return;
  }
  sidebar.classList.remove('yt-player-active', 'yt-player-mini', 'yt-player-collapsed', 'yt-player-opening', 'yt-player-fullscreen');
  applyYtMiniPreferences(sidebar);
  sidebar.innerHTML = buildYtSidebarHtml();
  placeYtSidebar($('content'), sidebar);
  initYtPager(sidebar);
  bindYtSidebarClicks(sidebar);
  requestAnimationFrame(() => {
    const row = sidebar.querySelector('.yt-scroll-row');
    if (!row) return;
    row.style.scrollBehavior = 'auto';
    row.scrollLeft = ytReturnScrollLeft;
    requestAnimationFrame(() => row.style.removeProperty('scroll-behavior'));
  });
}
function loadYtPlayerApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (previousReady) previousReady();
      resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return ytApiPromise;
}
function destroyYtPlayer() {
  try { ytPlayer?.destroy(); } catch(e) {}
  ytPlayer = null;
  ytMiniEngaged = false;
  ytPlaybackIntent = false;
  ytPlaybackStartedAt = 0;
  ytLastKnownTime = 0;
  ytMiniCollapsed = false;
  document.querySelector('.yt-sidebar')?.classList.remove('yt-player-mini');
}
function applyYtMiniPreferences(sidebar) {
  if (!sidebar) return;
  sidebar.dataset.miniCorner = S.ytMiniCorner;
  sidebar.dataset.miniSize = S.ytMiniSize;
  sidebar.classList.toggle('yt-player-collapsed', ytMiniCollapsed);
}
function syncYtMiniPlayer() {
  const sidebar = document.querySelector('.yt-sidebar.yt-player-active');
  const stage = sidebar?.querySelector('.yt-player-stage');
  if (sidebar?.classList.contains('yt-player-fullscreen')) return;
  if (!sidebar || !stage) {
    ytMiniEngaged = false;
    return;
  }
  const rect = stage.getBoundingClientRect();
  const top = $('navbar')?.getBoundingClientRect().bottom || 0;
  const visible = rect.bottom > top && rect.top < window.innerHeight;
  ytMiniEngaged = !visible;
  sidebar.classList.toggle('yt-player-mini', ytMiniEngaged && !visible);
  applyYtMiniPreferences(sidebar);
}
function cycleYtMiniSize() {
  const sizes = ['s','m','l'];
  S.ytMiniSize = sizes[(sizes.indexOf(S.ytMiniSize) + 1) % sizes.length];
  saveSettings();
  applyYtMiniPreferences(document.querySelector('.yt-sidebar'));
}
function toggleYtMiniCollapsed() {
  ytMiniCollapsed = !ytMiniCollapsed;
  applyYtMiniPreferences(document.querySelector('.yt-sidebar'));
}
function startYtMiniDrag(ev, sidebar) {
  if (!sidebar.classList.contains('yt-player-mini') || ytMiniCollapsed) return;
  const frame = sidebar.querySelector('.yt-player-frame-wrap');
  if (!frame) return;
  ev.preventDefault();
  ev.stopPropagation();
  const start = frame.getBoundingClientRect();
  const dx = ev.clientX - start.left;
  const dy = ev.clientY - start.top;
  frame.classList.add('dragging');
  const move = moveEv => {
    const left = Math.max(8, Math.min(window.innerWidth - start.width - 8, moveEv.clientX - dx));
    const top = Math.max(8, Math.min(window.innerHeight - start.height - 8, moveEv.clientY - dy));
    Object.assign(frame.style, { left:`${left}px`, top:`${top}px`, right:'auto', bottom:'auto' });
  };
  const end = endEv => {
    const rect = frame.getBoundingClientRect();
    const vertical = rect.top + rect.height / 2 < window.innerHeight / 2 ? 't' : 'b';
    const horizontal = rect.left + rect.width / 2 < window.innerWidth / 2 ? 'l' : 'r';
    S.ytMiniCorner = vertical + horizontal;
    saveSettings();
    frame.classList.remove('dragging');
    frame.style.removeProperty('left');
    frame.style.removeProperty('top');
    frame.style.removeProperty('right');
    frame.style.removeProperty('bottom');
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    applyYtMiniPreferences(sidebar);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
async function setupYtPlayer(sidebar) {
  const frame = sidebar.querySelector('.yt-player-frame');
  if (!frame) return;
  ytPlaybackIntent = true;
  ytPlaybackStartedAt = Date.now();
  requestYtAutoplay(sidebar);
  try {
    const YT = await loadYtPlayerApi();
    if (!frame.isConnected || !ytActiveVideoId) return;
    ytPlayer = new YT.Player(frame, {
      events: {
        onReady: ev => {
          ytPlayer = ev.target;
          try { ev.target.playVideo(); } catch(e) {}
        },
        onStateChange: ev => {
          const currentTime = Number(ev.target?.getCurrentTime?.()) || 0;
          ytLastKnownTime = currentTime;
          if (ev.data === 1) {
            ytPlaybackIntent = true;
            ytPlaybackStartedAt = Date.now() - currentTime * 1000;
          } else if (ev.data === 0 || ev.data === 2) {
            ytPlaybackIntent = false;
          }
          syncYtMiniPlayer();
        }
      }
    });
  } catch(e) {}
}
function getYtPlaybackTime() {
  const exact = Number(ytPlayer?.getCurrentTime?.());
  if (Number.isFinite(exact) && exact > 0) return exact;
  if (ytPlaybackIntent && ytPlaybackStartedAt) return (Date.now() - ytPlaybackStartedAt) / 1000;
  return ytLastKnownTime;
}
async function refreshYtFeed(ev) {
  if (ev) ev.stopPropagation();
  await loadYouTube(true);
}
function mergeSplitLayouts(container) {
  if (!container) return;
  container.querySelectorAll('.yt-section-divider').forEach(el => el.remove());
  ['grid-layout', 'list-layout', 'reader-layout'].forEach(cls => {
    const nodes = [...container.children].filter(el => el.classList && el.classList.contains(cls));
    if (nodes.length < 2) return;
    const first = nodes[0];
    nodes.slice(1).forEach(node => {
      while (node.firstChild) first.appendChild(node.firstChild);
      node.remove();
    });
  });
}
function removeYtSidebar() {
  const content = $('content');
  if (!content) return;
  destroyYtPlayer();
  content.querySelectorAll('.yt-wrap').forEach(wrap => {
    const parent = wrap.parentElement;
    const mainDiv = wrap.firstElementChild;
    if (mainDiv && (parent === content || parent?.classList.contains('magazine-layout'))) {
      while (mainDiv.firstChild) parent.insertBefore(mainDiv.firstChild, wrap);
    }
    wrap.remove();
  });
  content.querySelectorAll('.yt-sidebar').forEach(sidebar => {
    sidebar._ytIndicatorObserver?.disconnect();
    sidebar.remove();
  });
  mergeSplitLayouts(content);
}
function placeYtSidebar(content, sidebar) {
  if (sidebar.classList.contains('yt-player-active')) {
    document.body.appendChild(sidebar);
    return;
  }
  const flipSlot = content.querySelector('[data-flip-youtube]');
  if (flipSlot) {
    flipSlot.appendChild(sidebar);
    return;
  }
  const magLayout = content.querySelector('.magazine-layout');
  const heroCluster = magLayout?.querySelector('.ix-hero-cluster');
  if (magLayout && heroCluster) {
    const afterHero = heroCluster.nextElementSibling;
    magLayout.insertBefore(sidebar, afterHero?.classList.contains('ix-hero-separator') ? afterHero.nextSibling : heroCluster.nextSibling);
    return;
  }
  content.appendChild(sidebar);
}
function initFlipYoutubeIndicator(sidebar, pages, goToPage) {
  const heading = sidebar.closest('.flip-page-youtube')?.querySelector('.flip-briefs-heading');
  if (!heading) return () => {};
  heading.innerHTML = `<div class="yt-page-indicator" role="navigation" aria-label="YouTube-oldalak" data-yt-indicator>
    ${pages.map((_, index) => `<button class="yt-indicator-stop" type="button" aria-label="${index + 1}. YouTube-oldal, összesen ${pages.length}" data-yt-page="${index}"></button>`).join('')}
    <span class="yt-indicator-pill" aria-hidden="true">YOUTUBE</span>
  </div>`;
  const indicator = heading.firstElementChild;
  const pill = indicator.querySelector('.yt-indicator-pill');
  const stops = [...indicator.querySelectorAll('.yt-indicator-stop')];
  let active = -1;
  const measure = () => {
    if (!pill.offsetWidth) return;
    const available = heading.clientWidth - parseFloat(getComputedStyle(heading).paddingRight);
    const step = Math.min(16, Math.max(0, (available - pill.offsetWidth) / Math.max(1, pages.length - 1)));
    indicator.style.setProperty('--yt-pill-width', `${pill.offsetWidth}px`);
    indicator.style.setProperty('--yt-indicator-step', `${step}px`);
  };
  sidebar._ytIndicatorObserver = new ResizeObserver(measure);
  sidebar._ytIndicatorObserver.observe(heading);
  sidebar._ytIndicatorObserver.observe(pill);
  measure();
  stops.forEach((stop, index) => { stop.onclick = () => goToPage(index); });
  return index => {
    if (active === index) return;
    const initial = active < 0;
    active = index;
    indicator.classList.toggle('is-initial', initial);
    indicator.style.setProperty('--yt-active-page', index);
    stops.forEach((stop, i) => {
      stop.classList.toggle('is-active', i === index);
      if (i === index) stop.setAttribute('aria-current', 'page');
      else stop.removeAttribute('aria-current');
    });
    if (initial) requestAnimationFrame(() => indicator.classList.remove('is-initial'));
  };
}
function initYtPager(sidebar) {
  sidebar._ytIndicatorObserver?.disconnect();
  const row = sidebar.querySelector('.yt-scroll-row');
  if (!row) {
    sidebar.closest('.flip-page-youtube')?.querySelectorAll('.yt-indicator-stop').forEach(stop => { stop.disabled = true; });
    return;
  }
  const pages = [...row.querySelectorAll('.yt-page')];
  sidebar.classList.toggle('yt-has-pager', pages.length > 1);
  const pageLeft = index => pages[index] ? pages[index].offsetLeft - row.offsetLeft : 0;
  const currentPage = () => {
    if (!pages.length) return 0;
    return pages.reduce((best, page, i) => (
      Math.abs(pageLeft(i) - row.scrollLeft) < Math.abs(pageLeft(best) - row.scrollLeft) ? i : best
    ), 0);
  };
  const goToPage = index => row.scrollTo({
    left: pageLeft(index),
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  });
  const syncIndicator = initFlipYoutubeIndicator(sidebar, pages, goToPage);
  const syncEdges = () => {
    const index = currentPage();
    syncIndicator(index);
    sidebar.classList.toggle('has-left', index > 0);
    sidebar.classList.toggle('has-right', index < pages.length - 1);
  };
  row.onscroll = syncEdges;
  requestAnimationFrame(syncEdges);
  sidebar.querySelectorAll('.yt-page-btn').forEach(btn => {
    btn.onclick = () => {
      const dir = Number(btn.dataset.dir) || 0;
      const next = Math.max(0, Math.min(pages.length - 1, currentPage() + dir));
      goToPage(next);
      requestAnimationFrame(syncEdges);
    };
  });
}
function bindYtSidebarClicks(sidebar) {
  sidebar.onpointerdown = ev => {
    const drag = ev.target.closest('[data-yt-drag]');
    if (drag) {
      startYtMiniDrag(ev, sidebar);
    }
  };
  sidebar.onclick = ev => {
    if (ev.target.closest('[data-yt-drag]')) return;
    if (ev.target.closest('[data-yt-size]')) {
      ev.preventDefault();
      cycleYtMiniSize();
      return;
    }
    if (ev.target.closest('[data-yt-collapse]')) {
      ev.preventDefault();
      toggleYtMiniCollapsed();
      return;
    }
    if (ev.target.closest('[data-yt-sort-toggle]')) {
      S.ytSortMode = S.ytSortMode === 'time' ? 'channel' : 'time';
      saveSettings();
      injectYtSidebar();
      return;
    }
    if (ev.target.closest('.yt-page-btn')) return;
    if (ev.target.closest('[data-yt-close]')) {
      ev.preventDefault();
      ev.stopPropagation();
      closeYtPlayer();
      return;
    }
    const external = ev.target.closest('.yt-player-external');
    if (external) {
      const seconds = Math.max(0, Math.floor(getYtPlaybackTime()));
      const videoId = ytActiveVideoId;
      if (videoId) external.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}${seconds ? `&t=${seconds}s` : ''}`;
      try { ytPlayer?.pauseVideo?.(); } catch(e) {}
      return;
    }
    const card = ev.target.closest('[data-yt-video-id]');
    if (card && sidebar.contains(card)) {
      ev.preventDefault();
      ev.stopPropagation();
      const video = ytVideoById(card.dataset.ytVideoId);
      if (!video) return;
      ytReturnScrollLeft = sidebar.querySelector('.yt-scroll-row')?.scrollLeft || 0;
      animateYtOpen(card, video);
    }
  };
}
function preserveActiveYtPlayer(render) {
  const content = $('content');
  const player = content?.querySelector('.yt-sidebar.yt-player-active');
  if (player) player.remove();
  render();
  if (!player || !content) return;
  content.querySelectorAll('.yt-sidebar').forEach(sidebar => sidebar.remove());
  placeYtSidebar(content, player);
  requestAnimationFrame(syncYtMiniPlayer);
}
function requestYtAutoplay(sidebar) {
  const frame = sidebar.querySelector('.yt-player-frame');
  if (!frame) return;
  const play = () => {
    try {
      frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), 'https://www.youtube.com');
    } catch(e) {}
  };
  frame.addEventListener('load', () => setTimeout(play, 80), { once: true });
  setTimeout(play, 350);
  setTimeout(play, 900);
}
function injectYtSidebar() {
  if (ytActiveVideoId && document.body.querySelector(':scope > .yt-sidebar.yt-player-active')) return;
  const content = $('content');
  if (!content) return;
  const flipLayout = content.querySelector('.flip-layout');
  if (flipLayout && S.showYoutube !== !!flipLayout.querySelector('[data-flip-youtube]')) {
    renderArticles();
    return;
  }
  if (!S.showYoutube) {
    removeYtSidebar();
    return;
  }
  if (!S.ytChannels.length && S.layout !== 'flip') {
    removeYtSidebar();
    return;
  }
  if (content.querySelector('.spinner')) return;
  const existing = content.querySelector('.yt-sidebar');
  if (existing) {
    destroyYtPlayer();
    existing.style.pointerEvents = '';
    existing.classList.remove('yt-player-opening');
    existing.classList.toggle('yt-player-active', !!ytActiveVideoId);
    applyYtMiniPreferences(existing);
    if (ytActiveVideoId) document.body.appendChild(existing);
    existing.innerHTML = buildYtSidebarHtml();
    if (!ytActiveVideoId) placeYtSidebar(content, existing);
    initYtPager(existing);
    bindYtSidebarClicks(existing);
    setupYtPlayer(existing);
    return;
  }
  const sidebar = document.createElement('aside');
  sidebar.className = 'yt-sidebar';
  sidebar.classList.toggle('yt-player-active', !!ytActiveVideoId);
  applyYtMiniPreferences(sidebar);
  sidebar.style.pointerEvents = '';
  sidebar.innerHTML = buildYtSidebarHtml();
  placeYtSidebar(content, sidebar);
  initYtPager(sidebar);
  bindYtSidebarClicks(sidebar);
  setupYtPlayer(sidebar);
}
function openYtVideo(videoId) {
  if (!videoId) return;
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  window.open(url, '_blank', 'noopener');
}
function renderSYtChannels() {
  const c = $('sYtList');
  if (!c) return;
  if (!S.ytChannels.length) {
    destroySortableList(c);
    c.innerHTML = '<div style="font-size:.78rem;color:var(--muted);padding:4px 0">Nincs csatorna.</div>';
    return;
  }
  c.innerHTML = S.ytChannels.map((ch, i) => settingsRow({
    kind: 'yt', id: ch.id, i, total: S.ytChannels.length,
    name: ch.name || ch.id, url: ch.id, title: 'Csatorna handle / ID — kattints a szerkesztéshez',
    placeholder: '@handle vagy channel ID'
  })).join('');
  bindSortableList(c, S.ytChannels, () => { saveYtChannels(); renderSYtChannels(); injectYtSidebar(); });
}
function deleteYtChannel(id) {
  const ch = S.ytChannels.find(c => c.id === id);
  confirmDialog(`"${ch?.name || id}" csatorna törlése visszavonhatatlan.`, () => {
    S.ytChannels = S.ytChannels.filter(c => c.id !== id);
    saveYtChannels({ allowEmpty: true });
    ytVideos = ytVideos.filter(v => v.channelId !== id);
    try { localStorage.removeItem('flux_yt_cache'); } catch(e) {}
    renderSYtChannels();
    injectYtSidebar();
    toast('Csatorna törölve.');
  }, null, { title: 'Csatorna törlése', okLabel: 'Törlés' });
}
function openAddYtModal() {
  $('ytChannelInput').value = '';
  $('ytErr').classList.remove('show');
  clearYtChoices();
  $('confirmYt').disabled = false;
  $('confirmYt').textContent = 'Hozzáadás';
  $('addYtModal').classList.add('open');
  $('overlay').classList.add('open');
  setTimeout(() => $('ytChannelInput').focus(), 80);
}
function closeAddYtModal() {
  $('addYtModal').classList.remove('open');
  $('overlay').classList.remove('open');
  clearYtChoices();
}
function clearYtChoices() {
  const list = $('ytChoiceList');
  if (!list) return;
  list.innerHTML = '';
  list.classList.remove('show');
}
function renderYtChoices(results) {
  const list = $('ytChoiceList');
  if (!list) return;
  list.innerHTML = results.map(r => `<button class="yt-choice" type="button" data-id="${e(r.id)}">
    <span class="yt-choice-mark">YT</span>
    <span class="yt-choice-main">
      <span class="yt-choice-name">${e(r.name)}</span>
      <span class="yt-choice-meta">${e(r.handle || r.id)}</span>
    </span>
  </button>`).join('');
  list.classList.toggle('show', results.length > 0);
}
async function submitAddYt(forcedInput) {
  const input = (typeof forcedInput === 'string' ? forcedInput : $('ytChannelInput').value).trim();
  if (!input) return;
  const parsed = extractYtChannelId(input);
  const debug = [];
  const btn = $('confirmYt');
  btn.disabled = true; btn.textContent = 'Betöltés...';
  $('ytErr').classList.remove('show');
  clearYtChoices();
  const lookup = await fetchYtLookup(input).catch(() => null);
  debug.push(`api:${lookup ? 'ok' : 'no'}`);
  if (lookup?.results) {
    if (!lookup.results.length && /^[A-Za-z0-9._-]{2,}$/.test(input)) {
      const handleLookup = await fetchYtLookup('@' + input).catch(() => null);
      if (handleLookup?.id) {
        renderYtChoices([{
          id: handleLookup.id,
          idType: 'id',
          name: handleLookup.name || input,
          handle: '@' + input
        }]);
        btn.disabled = false;
        btn.textContent = 'Hozzáadás';
        return;
      }
    }
    if (!lookup.results.length) {
      $('ytErr').textContent = 'Nem találtam csatornát. Próbálj pontosabb nevet, @handle-t, URL-t vagy videó linket.';
      $('ytErr').classList.add('show');
      btn.disabled = false;
      btn.textContent = 'Hozzáadás';
      return;
    }
    renderYtChoices(lookup.results);
    btn.disabled = false;
    btn.textContent = 'Hozzáadás';
    return;
  }
  if (!parsed && !lookup) {
    $('ytErr').textContent = 'Nem találtam csatornát. Próbálj pontosabb nevet, @handle-t, URL-t vagy videó linket.';
    $('ytErr').classList.add('show');
    btn.disabled = false; btn.textContent = 'Hozzáadás';
    return;
  }
  const resolved = lookup || await resolveYtInputToChannel(parsed).catch(() => null);
  if (parsed) debug.push(`parsed:${parsed.type}`);
  debug.push(`resolved:${resolved ? resolved.idType : 'no'}`);
  let idType = resolved?.idType || (
    parsed?.type === 'id' ? 'id' :
    parsed?.type === 'user' ? 'user' :
    parsed?.type === 'handle' ? 'handle' :
    parsed?.type === 'video' ? resolved?.idType || null :
    parsed?.type === 'url' ? 'url' :
    null
  );
  let chId = resolved?.id || parsed?.value;
  let presetName = resolved?.name || '';
  if (S.ytChannels.find(ch => ch.id === chId)) {
    toast('Ez a csatorna már hozzáadva.'); closeAddYtModal(); return;
  }
  let videos = [];
  let channelName = '';
  if (lookup?.videos?.length) {
    videos = lookup.videos;
    channelName = lookup.name || presetName;
    debug.push(`apiFeed:${videos.length}`);
  } else if (idType) {
    const tempCh = { id: chId, name: chId, idType };
    const feedResult = await fetchYtChannelVideos(tempCh).catch(() => ({ videos: [], channelName: '' }));
    videos = feedResult.videos;
    channelName = feedResult.channelName || presetName;
    debug.push(`feed:${videos.length}`);
  }
  if (!videos.length && parsed?.type === 'handle') {
    const pageResult = await fetchYtVideosFromChannelPage(`https://www.youtube.com/@${parsed.value}/videos`, chId, channelName || chId).catch(() => ({ videos: [], channelName: '' }));
    videos = pageResult.videos;
    channelName = pageResult.channelName || channelName;
    debug.push(`handlePage:${videos.length}`);
  }
  if (!videos.length && parsed?.type === 'url') {
    const pageResult = await fetchYtVideosFromChannelPage(parsed.value.replace(/\/+$/, '') + '/videos', chId, channelName || chId).catch(() => ({ videos: [], channelName: '' }));
    videos = pageResult.videos;
    channelName = pageResult.channelName || channelName;
    debug.push(`urlPage:${videos.length}`);
  }
  if (!videos.length) {
    $('ytErr').textContent = `Nem sikerült betölteni. Debug: ${debug.join(', ')}`;
    $('ytErr').classList.add('show');
    btn.disabled = false; btn.textContent = 'Hozzáadás';
    return;
  }
  const ch = { id: chId, name: channelName || presetName || chId, idType };
  S.ytChannels.push(ch);
  saveYtChannels();
  videos.forEach(v => { ytVideoMap[v.videoId] = v; });
  ytVideos = [...ytVideos, ...videos].sort((a, b) => b.date - a.date);
  try {
    localStorage.setItem('flux_yt_cache', JSON.stringify({
      ts: Date.now(),
      sig: ytCacheSignature(),
      videos: ytVideos
    }));
  } catch(e) {}
  renderSYtChannels();
  closeAddYtModal();
  injectYtSidebar();
  toast(`"${ch.name}" csatorna hozzáadva!`);
}
const F1_HU = ['jan','feb','már','ápr','máj','jún','júl','aug','szep','okt','nov','dec'];
const F1_DATA_BASE = 'https://elijahcreative.github.io/F1/2023/Data';
const F1_TTL  = 30 * 60 * 1000;
const F1_COUNTRY_HU = {
  Australia: 'Ausztrália',
  Azerbaijan: 'Azerbajdzsán',
  Austria: 'Ausztria',
  Bahrain: 'Bahrein',
  Belgium: 'Belgium',
  Brazil: 'Brazília',
  Canada: 'Kanada',
  China: 'Kína',
  Hungary: 'Magyarország',
  Italy: 'Olaszország',
  Japan: 'Japán',
  Monaco: 'Monaco',
  Mexico: 'Mexikó',
  Netherlands: 'Hollandia',
  Qatar: 'Katar',
  'Saudi Arabia': 'Szaúd-Arábia',
  Singapore: 'Szingapúr',
  Spain: 'Spanyolország',
  UK: 'Nagy-Britannia',
  'Great Britain': 'Nagy-Britannia',
  USA: 'Egyesült Államok',
  'U.A. Emirates': 'Egyesült Arab Emírségek',
  UAE: 'Egyesült Arab Emírségek'
};
const F1_FLAG_MAP = {
  Bahrain: 'https://img.icons8.com/color/96/bahrain-circular.png',
  'Saudi Arabia': 'https://img.icons8.com/color/96/saudi-arabia-circular.png',
  Australia: 'https://img.icons8.com/color/96/australia-circular.png',
  Japan: 'https://img.icons8.com/color/96/japan-circular.png',
  China: 'https://img.icons8.com/color/96/china-circular.png',
  USA: 'https://img.icons8.com/color/96/usa-circular.png',
  Italy: 'https://img.icons8.com/color/96/italy-circular.png',
  Monaco: 'https://img.icons8.com/color/96/monaco-circular.png',
  Canada: 'https://img.icons8.com/color/96/canada-circular.png',
  Spain: 'https://img.icons8.com/color/96/spain-circular.png',
  Austria: 'https://img.icons8.com/color/96/austria-circular.png',
  UK: 'https://img.icons8.com/color/96/great-britain-circular.png',
  'Great Britain': 'https://img.icons8.com/color/96/great-britain-circular.png',
  Belgium: 'https://img.icons8.com/color/96/belgium-circular.png',
  Hungary: 'https://img.icons8.com/color/96/hungary-circular.png',
  Netherlands: 'https://img.icons8.com/color/96/netherlands-circular.png',
  Azerbaijan: 'https://img.icons8.com/color/96/azerbaijan-circular.png',
  Singapore: 'https://img.icons8.com/color/96/singapore-circular.png',
  Mexico: 'https://img.icons8.com/color/96/mexico-circular.png',
  Brazil: 'https://img.icons8.com/color/96/brazil-circular.png',
  Qatar: 'https://img.icons8.com/color/96/qatar-circular.png',
  'U.A. Emirates': 'https://img.icons8.com/color/96/united-arab-emirates-circular.png',
  UAE: 'https://img.icons8.com/color/96/united-arab-emirates-circular.png'
};
const F1_FLAG_EMOJI_MAP = {
  '🇦🇺': F1_FLAG_MAP.Australia,
  '🇦🇿': F1_FLAG_MAP.Azerbaijan,
  '🇧🇭': F1_FLAG_MAP.Bahrain,
  '🇧🇪': F1_FLAG_MAP.Belgium,
  '🇧🇷': F1_FLAG_MAP.Brazil,
  '🇨🇦': F1_FLAG_MAP.Canada,
  '🇨🇳': F1_FLAG_MAP.China,
  '🇭🇺': F1_FLAG_MAP.Hungary,
  '🇮🇹': F1_FLAG_MAP.Italy,
  '🇯🇵': F1_FLAG_MAP.Japan,
  '🇲🇽': F1_FLAG_MAP.Mexico,
  '🇲🇨': F1_FLAG_MAP.Monaco,
  '🇳🇱': F1_FLAG_MAP.Netherlands,
  '🇦🇹': F1_FLAG_MAP.Austria,
  '🇶🇦': F1_FLAG_MAP.Qatar,
  '🇸🇦': F1_FLAG_MAP['Saudi Arabia'],
  '🇸🇬': F1_FLAG_MAP.Singapore,
  '🇪🇸': F1_FLAG_MAP.Spain,
  '🇦🇪': F1_FLAG_MAP.UAE,
  '🇬🇧': F1_FLAG_MAP.UK,
  '🇺🇸': F1_FLAG_MAP.USA
};
const F1_WEEKDAYS = ['V','H','K','SZE','CS','P','SZO'];
function parseF1Date(value) {
  return value ? new Date(value) : null;
}
function stripF1Country(country) {
  return String(country || '').replace(/^[^A-Za-zÀ-ž]+/, '').trim();
}
function f1CountryHu(countryEn) {
  return F1_COUNTRY_HU[countryEn] || countryEn;
}
function f1FlagEmoji(country) {
  return String(country || '').match(/[\u{1F1E6}-\u{1F1FF}]{2}/u)?.[0] || '';
}
function f1FlagUrl(countryRaw, countryEn) {
  return F1_FLAG_EMOJI_MAP[f1FlagEmoji(countryRaw)] || F1_FLAG_MAP[countryEn] || '';
}
function f1DateLabel(date) {
  if (!date || Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((dayStart(date) - dayStart(today)) / 86400000);
  if (dayDiff === 0) return 'MA';
  if (dayDiff === 1) return 'HOLNAP';
  return `${F1_HU[date.getMonth()].toUpperCase()}. ${date.getDate()}`;
}
function f1TimeLabel(date) {
  if (!date || Number.isNaN(date.getTime())) return '';
  return `${F1_WEEKDAYS[date.getDay()]} ${date.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}`;
}
function f1ShortDate(date) {
  if (!date || Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}.${date.getDate()}`;
}
function f1CountdownTo(date, nowMs) {
  const days = f1DaysUntilLocalDay(date, nowMs);
  return days <= 0 ? 'Ma' : days === 1 ? 'Holnap' : `${days} nap`;
}
function f1DaysUntilLocalDay(date, nowMs) {
  const today = new Date(nowMs);
  const target = new Date(date);
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}
function f1StatusDaysTo(date, nowMs) {
  const days = f1DaysUntilLocalDay(date, nowMs);
  return days <= 1 ? 'KÖVETKEZŐ' : `${days} NAP`;
}
function f1EventSpecs(race) {
  const sprint = Boolean(race.Sprint || race.Sprintqual);
  const raw = sprint
    ? [
        ['FP1', 'FP1', 'practice'],
        ['Sprintqual', 'SP IDŐMÉRŐ', 'practice'],
        ['Sprint', 'SPRINT', 'practice'],
        ['Qual', 'IDŐMÉRŐ', 'qual'],
        ['Race', 'FUTAM', 'race']
      ]
    : [
        ['FP1', 'FP1', 'practice'],
        ['FP2', 'FP2', 'practice'],
        ['FP3', 'FP3', 'practice'],
        ['Qual', 'IDŐMÉRŐ', 'qual'],
        ['Race', 'FUTAM', 'race']
      ];
  return raw.map(([key, label, kind]) => ({
    key,
    label,
    kind,
    start: parseF1Date(race[key])
  }));
}
function f1RaceSelectionEnd(race) {
  const raceStart = parseF1Date(race.Race);
  if (raceStart && !Number.isNaN(raceStart.getTime())) return raceStart.getTime() + 3 * 3600000;
  const starts = f1EventSpecs(race).map(ev => ev.start?.getTime()).filter(Boolean);
  return starts.length ? Math.max(...starts) + 3600000 : 0;
}
function buildF1Model(races, standingsData, podiumData) {
  const nowMs = Date.now();
  const futureIndex = races.findIndex(race => f1RaceSelectionEnd(race) > nowMs);
  const selectedIndex = futureIndex >= 0 ? futureIndex : Math.max(0, races.length - 1);
  const race = races[selectedIndex] || races[0] || {};
  const countryRaw = String(race.Country || '').trim();
  const countryEn = stripF1Country(race.Country);
  const countryHu = f1CountryHu(countryEn);
  const flagUrl = f1FlagUrl(race.Country, countryEn);
  const city = race.City || countryEn || 'F1';
  const specs = f1EventSpecs(race);
  let liveIndex = -1;
  let nextIndex = -1;
  let progress = -1;
  const events = specs.map((ev, i) => {
    const startMs = ev.start?.getTime();
    const liveEndMs = startMs ? startMs + (ev.kind === 'race' ? 2 : 1) * 3600000 : 0;
    let state = '';
    if (startMs && nowMs >= startMs && nowMs < liveEndMs) {
      state = 'live';
      if (liveIndex < 0) liveIndex = i;
      progress = Math.max(progress, i);
    } else if (startMs && nowMs >= liveEndMs) {
      state = 'done';
      progress = Math.max(progress, i);
    } else if (startMs && nextIndex < 0) {
      state = 'next';
      nextIndex = i;
    }
    return {
      ...ev,
      state,
      statusLabel: '',
      isCurrent: false,
      dateLabel: f1DateLabel(ev.start),
      timeLabel: f1TimeLabel(ev.start)
    };
  });
  const currentIndex = liveIndex >= 0 ? liveIndex : nextIndex;
  if (currentIndex >= 0) events[currentIndex].isCurrent = true;
  if (liveIndex >= 0) events[liveIndex].statusLabel = 'ÉLŐ';
  else if (nextIndex >= 0) events[nextIndex].statusLabel = f1StatusDaysTo(events[nextIndex].start, nowMs);
  const standings = (standingsData.Standings || [])
    .filter(s => s.Name && s.Points != null);
  const standingsTop5 = standings
    .slice(0, 5)
    .map(s => ({ name: s.Name, points: s.Points }));
  const finaleDate = parseF1Date(race.Race);
  let seasonReview = null;
  if (futureIndex < 0 && finaleDate?.getTime() && standingsData.final === 'yes' && standings.length) {
    const [podiumRace, ...podium] = podiumData?.Podiums || [];
    seasonReview = {
      year: finaleDate.getUTCFullYear(),
      drivers: standings.filter(s => Number(s.Place) > 0).sort((a, b) => Number(a.Place) - Number(b.Place)),
      podium: podiumRace?.City === race.City
        ? podium.filter(s => s.Name && Number(s.Place) >= 1 && Number(s.Place) <= 3)
          .sort((a, b) => Number(a.Place) - Number(b.Place)).map(s => s.Name)
        : []
    };
  }
  const upcoming = races
    .slice(selectedIndex + 1, selectedIndex + 5)
    .map(r => ({ city: r.City || stripF1Country(r.Country), dateLabel: f1ShortDate(parseF1Date(r.Race)) }));
  return {
    version: 12,
    city,
    countryRaw,
    countryEn,
    countryHu,
    flagUrl,
    events,
    progress: Math.max(progress, 0),
    activeProgress: Math.max(progress, currentIndex, 0),
    liveEvent: liveIndex >= 0 ? events[liveIndex] : null,
    nextEvent: nextIndex >= 0 ? events[nextIndex] : null,
    countdown: nextIndex >= 0 ? f1CountdownTo(events[nextIndex].start, nowMs) : '',
    standingsTop5,
    seasonReview,
    upcoming,
    ts: Date.now()
  };
}
function renderF1SeasonReview(review, city) {
  const driverRow = driver => `
    <span class="f1-review-rank">${e(String(driver.Place).padStart(2, '0'))}</span>
    <strong>${e(driver.Name)}</strong>
    <span class="f1-review-team">${e(driver.Team)}</span>
    <span class="f1-review-points">${e(String(driver.Points))}</span>`;
  const [champion, ...drivers] = review.drivers;
  const footer = [`Záró: ${city}`, review.podium.join(', ')].filter(Boolean).join(' · ');
  return `
    <div class="f1-review-caption">${review.year} · Záró tabella</div>
    <div class="f1-review-champion">${driverRow(champion)}</div>
    <table class="f1-review-table" aria-label="Záró tabella">
      <tbody>${drivers.map(driver => `<tr>
        <td class="f1-review-rank">${e(String(driver.Place).padStart(2, '0'))}</td>
        <th scope="row">${e(driver.Name)}</th>
        <td class="f1-review-team">${e(driver.Team)}</td>
        <td class="f1-review-points">${e(String(driver.Points))}</td>
      </tr>`).join('')}</tbody>
    </table>
    <div class="f1-review-caption f1-review-footer">${e(footer)}</div>`;
}
function renderF1(f1) {
  const el = document.getElementById('navF1');
  if (!el) return;
  if (!S.showF1) { clearWidget('navF1'); return; }
  el.style.display = '';
  const review = Number(f1.seasonReview?.drivers[0]?.Place) === 1 ? f1.seasonReview : null;
  const ticker = f1.standingsTop5.map(s => `<span>${e(s.name)} ${e(s.points)}</span>`).join('');
  const eventHtml = f1.events.map(ev => `
    <div class="f1-event ${ev.state} ${ev.kind}${ev.isCurrent ? ' current' : ''}">
      <div class="f1-event-status">${ev.statusLabel}</div>
      <div class="f1-event-dot"></div>
      <div class="f1-event-label">${e(ev.label)}</div>
      <div class="f1-event-date">${ev.state === 'done' ? 'VÉGE' : e(ev.dateLabel)}</div>
      <div class="f1-event-time">${ev.state === 'done' ? '' : e(ev.timeLabel)}</div>
    </div>`).join('');
  const upcoming = f1.upcoming.map(r => `<span>${e(r.city.toUpperCase())} ${e(r.dateLabel)}</span>`).join('');
  const navStatus = f1.liveEvent ? 'Élő' : f1.nextEvent ? f1.countdown : 'Vége';
  const navEvent = f1.liveEvent?.label || f1.nextEvent?.label || f1.city;
  const progress = Math.min(Math.max(Number(f1.activeProgress ?? f1.progress) || 0, 0), 4);
  const progressHtml = [1, 2, 3, 4].map(i => `<span class="f1-track-seg f1-track-seg-${i}${i <= progress ? ' active' : ''}" style="--f1-start-gap:${f1.events[i - 1]?.isCurrent ? 14 : 9}px;--f1-end-gap:${f1.events[i]?.isCurrent ? 14 : 9}px"></span>`).join('');
  const flag = f1.flagUrl ? `<span class="f1-flag"><img src="${e(f1.flagUrl)}" alt=""></span>` : '<span class="f1-flag is-empty"></span>';
  const titleFlag = f1FlagEmoji(f1.countryRaw);
  const titleCountry = f1.countryHu || f1.countryEn;
  el.innerHTML = `
    <span class="f1-badge">
      ${review ? '<span class="f1-badge-city">F1</span>' : `${flag}
      <span class="f1-badge-city f1-badge-place">${e(f1.city)}</span>
      <span class="f1-badge-city f1-badge-event">${e(navEvent)}</span>`}
      <span class="f1-badge-countdown">${review ? 'Szezon vége' : e(navStatus)}</span>
    </span>
    <div class="f1-popup nav-widget-popup" id="f1Popup">
      <div class="f1-card">
        ${review ? renderF1SeasonReview(review, f1.city) : `<div class="f1-ticker">${ticker}</div>
        <div class="f1-title f1-title-combined"><span>${e(f1.city)}</span>${titleFlag ? `<span class="f1-title-flag">${e(titleFlag)}</span>` : ''}<strong>${e(titleCountry)}</strong></div>
        <div class="f1-track">
          <div class="f1-trackline">${progressHtml}</div>
          <div class="f1-events">${eventHtml}</div>
        </div>
        <div class="f1-upcoming">${upcoming || (f1.events.some(ev => ev.kind === 'race' && ev.dateLabel) ? '<span>SZEZON VÉGE</span>' : '')}</div>`}
      </div>
    </div>`;
  const popup = el.querySelector('#f1Popup');
  setupHoverTapPopup(el, popup, 'f1-open');
  const card = popup.querySelector('.f1-card');
  const title = popup.querySelector('.f1-title');
  const footer = popup.querySelector('.f1-review-footer');
  const fitTitle = () => {
    if (footer?.isConnected) {
      card.style.removeProperty('--f1-review-caption-size');
      const available = footer.clientWidth;
      if (available && footer.scrollWidth > available) {
        const size = parseFloat(getComputedStyle(footer).fontSize);
        card.style.setProperty('--f1-review-caption-size', `${size * available / (footer.scrollWidth + 2)}px`);
      }
    }
    if (!title?.isConnected) return;
    title.style.fontSize = '';
    title.classList.remove('f1-title-wrap');
    const style = getComputedStyle(title);
    const available = title.clientWidth;
    const gap = parseFloat(style.columnGap) || 0;
    const children = [...title.children];
    const needed = children.reduce((sum, child) => sum + Math.max(child.scrollWidth, child.getBoundingClientRect().width), 0) + gap * Math.max(0, children.length - 1);
    if (!available || !needed || needed <= available) return;
    const size = parseFloat(style.fontSize);
    const fitted = Math.max(12, size * available / needed * .97);
    title.style.fontSize = `${fitted}px`;
    if (fitted === 12 && needed * fitted / size > available) title.classList.add('f1-title-wrap');
  };
  const titleObserver = new ResizeObserver(fitTitle);
  titleObserver.observe(card);
  fitTitle();
  document.fonts?.ready.then(fitTitle);
  el._fluxPopupCleanup = () => { titleObserver.disconnect(); cleanup?.(); };
}
async function loadF1() {
  if (!S.showF1) { clearWidget('navF1'); return; }
  try {
    const cached = JSON.parse(localStorage.getItem('flux_f1') || 'null');
    if (cached?.version === 12 && Date.now() - cached.ts < F1_TTL) renderF1(cached);
  } catch(e) {}
  try {
    const [racesJ, standingsJ] = await Promise.all([
      fetch(`${F1_DATA_BASE}/races-new.json`, { cache: 'no-store' }).then(r=>r.json()),
      fetch(`${F1_DATA_BASE}/standings.json`, { cache: 'no-store' }).then(r=>r.json())
    ]);
    const races = racesJ.Races || [];
    const podium = standingsJ.final === 'yes' && !races.some(race => f1RaceSelectionEnd(race) > Date.now())
      ? await fetch(`${F1_DATA_BASE}/podiums.json`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        .then(response => response.ok ? response.json() : null).catch(() => null)
      : null;
    const f1 = buildF1Model(races, standingsJ, podium);
    localStorage.setItem('flux_f1', JSON.stringify(f1));
    renderF1(f1);
  } catch(e) { console.warn('F1 load error', e); }
}
const Config = {
  keys: SETTINGS_KEYS.filter(k => k !== 'activeUrl'),
  _toJSON() {
    return JSON.stringify({
      version: 1,
      settings: Object.fromEntries(this.keys.map(k => [k, S[k]])),
      feeds: S.feeds,
      ytChannels: S.ytChannels,
      readLater: S.readLater
    }, null, 2);
  },
  _apply(data) {
    if (!data || typeof data !== 'object') return;
    if (data.settings) this.keys.forEach(k => { if (data.settings[k] !== undefined) S[k] = data.settings[k]; });
    if (Array.isArray(data.feeds) && data.feeds.length) S.feeds = data.feeds;
    if (Array.isArray(data.ytChannels)) S.ytChannels = data.ytChannels;
    if (Array.isArray(data.readLater)) S.readLater = data.readLater.map(item => ({
      ...item,
      article: item.article ? { ...item.article, date: new Date(item.article.date) } : null
    })).filter(item => item.id && item.article);
  },
  save() {
    const blob = new Blob([this._toJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'flux-config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Config letöltve');
  },
  load() {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json';
    input.onchange = async () => {
      try {
        const text = await input.files[0].text();
        this._apply(JSON.parse(text));
        saveSettings(); saveFeeds(); saveYtChannels({ allowEmpty: true }); saveReadLater();
        Theme.apply(); renderSidebar(); renderSFeeds(); renderSYtChannels(); renderArticles();
        refreshAll();
        toast('Config betöltve');
      } catch(e) { toast('Hibás config fájl'); }
    };
    input.click();
  }
};
(async function init() {
  loadStorage();
  try { history.replaceState({ flux: 'home' }, '', location.href); } catch(e) {}
  Theme.apply();
  buildSettingsUI();
  renderSidebar();
  bindEvents();
  setupContentInteractions();
  setupPullToRefresh();
  setupArticleSwipeBack();
  updateLayoutBtns();
  const fitCoverFont = () => { if (S.layout === 'flip' && !flipGesture && !flipAnimating && !flipRewinding) fitFlipFrontCover($('content')?.querySelector('.flip-page.is-current')); };
  document.fonts?.ready.then(fitCoverFont);
  document.fonts?.addEventListener('loadingdone', fitCoverFont);
  syncWidgets();
  const navigation = performance.getEntriesByType?.('navigation')?.[0];
  const externalReturn = navigation?.type === 'back_forward' ? takeExternalReturn() : null;
  if (!externalReturn) {
    try { sessionStorage.removeItem(EXTERNAL_RETURN_KEY); } catch(e) {}
    loadYouTube(navigation?.type === 'reload');
  }
  const contentEl = document.getElementById('content');
  const navbar = document.getElementById('navbar');
  contentEl.addEventListener('scroll', () => {
    navbar.classList.toggle('scrolled', contentEl.scrollTop > 10);
    syncYtMiniPlayer();
  }, { passive: true });
  window.addEventListener('resize', syncYtMiniPlayer, { passive: true });
  if (externalReturn) {
    restoreExternalReturn(externalReturn);
    return;
  }
  const initialOpenUrl = openUrlParam();
  if (initialOpenUrl) {
    openArticleUrl(initialOpenUrl);
    if (S.feeds.length) refreshAll();
  } else if (S.feeds.length) {
    if (S.articles.length && isArticleCacheFresh()) {
      renderArticles();
      refreshAll();
    } else {
      refreshAll(true);
    }
  }
})();
