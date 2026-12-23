'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const QUOTES = [
  { key: 'kospi', market: 'korea', symbol: 'KRX:KOSPI', label: 'KOSPI', sub: '유가증권', digits: 2, chart: 'KRX:KOSPI' },
  { key: 'kosdaq', market: 'korea', symbol: 'KRX:KOSDAQ', label: 'KOSDAQ', sub: '코스닥', digits: 2, chart: 'KRX:KOSDAQ' },
  { key: 'spx', market: 'america', symbol: 'SP:SPX', label: 'S&P 500', sub: '미국', digits: 2, chart: 'FOREXCOM:SPXUSD' },
  { key: 'ixic', market: 'america', symbol: 'NASDAQ:IXIC', label: '나스닥', sub: '종합', digits: 2, chart: 'FOREXCOM:NSXUSD' },
  { key: 'sox', market: 'america', symbol: 'NASDAQ:SOX', label: 'SOX', sub: '반도체', digits: 2, chart: 'NASDAQ:SOX' },
  { key: 'dji', market: 'america', symbol: 'DJ:DJI', label: '다우', sub: '산업', digits: 2, chart: 'FOREXCOM:DJI' },
  { key: 'usdkrw', market: 'forex', symbol: 'FX_IDC:USDKRW', label: 'USD/KRW', sub: '원·달러', digits: 2, chart: 'FX_IDC:USDKRW' },
  { key: 'us10y', market: 'bonds', symbol: 'TVC:US10Y', label: '미국 10년', sub: '국채 수익률', digits: 3, suffix: '%', chart: 'TVC:US10Y' },
  { key: 'wti', market: 'futures', symbol: 'NYMEX:CL1!', label: 'WTI', sub: '원유 선물', digits: 2, prefix: '$', chart: 'TVC:USOIL' },
  { key: 'gold', market: 'cfd', symbol: 'TVC:GOLD', label: '금', sub: 'XAU', digits: 2, prefix: '$', chart: 'TVC:GOLD' },
  { key: 'btc', market: 'crypto', symbol: 'BITSTAMP:BTCUSD', label: '비트코인', sub: 'BTC', digits: 0, prefix: '$', chart: 'BITSTAMP:BTCUSD' }
];

const STOCK_FILTER = [
  { left: 'type', operation: 'equal', right: 'stock' },
  { left: 'is_primary', operation: 'equal', right: true },
  { left: 'market_cap_basic', operation: 'nempty' }
];
const SCAN_COLS = ['name', 'description', 'close', 'change', 'market_cap_basic', 'Value.Traded', 'volume', 'indexes'];

const CHARTS = [
  ['S&P 500', 'FOREXCOM:SPXUSD'],
  ['나스닥', 'FOREXCOM:NSXUSD'],
  ['다우', 'FOREXCOM:DJI'],
  ['SOX', 'NASDAQ:SOX'],
  ['삼성전자', 'KRX:005930'],
  ['SK하이닉스', 'KRX:000660'],
  ['엔비디아', 'NASDAQ:NVDA'],
  ['마이크론', 'NASDAQ:MU'],
  ['TSMC', 'NYSE:TSM'],
  ['ASML', 'NASDAQ:ASML'],
  ['원/달러', 'FX_IDC:USDKRW'],
  ['비트코인', 'BITSTAMP:BTCUSD'],
  ['금', 'TVC:GOLD']
];

const SUGGEST = [
  ['삼성전자', 'KRX:005930'],
  ['SK하이닉스', 'KRX:000660'],
  ['마이크론', 'NASDAQ:MU'],
  ['엔비디아', 'NASDAQ:NVDA'],
  ['TSMC', 'NYSE:TSM'],
  ['ASML', 'NASDAQ:ASML'],
  ['현대차', 'KRX:005380'],
  ['네이버', 'KRX:035420'],
  ['카카오', 'KRX:035720'],
  ['애플', 'NASDAQ:AAPL'],
  ['테슬라', 'NASDAQ:TSLA'],
  ['마이크로소프트', 'NASDAQ:MSFT'],
  ['이더리움', 'BITSTAMP:ETHUSD']
];
const KRX_NAMES = {
  '005930': '삼성전자',
  '000660': 'SK하이닉스',
  '005380': '현대차',
  '035420': '네이버',
  '035720': '카카오',
  '042700': '한미반도체',
  '000990': 'DB하이텍'
};
const DEFAULT_WL = ['KRX:005930', 'KRX:000660', 'NASDAQ:MU', 'NASDAQ:NVDA', 'NYSE:TSM', 'NASDAQ:ASML'];
const WL_KEY = 'hbj_watchlist';
const NAME_ALIAS = {
  '에스케이하이닉스': 'SK하이닉스',
  '에스케이스퀘어': 'SK스퀘어',
  '에스케이이노베이션': 'SK이노베이션',
  '에스케이텔레콤': 'SK텔레콤',
  '에스케이바이오팜': 'SK바이오팜',
  '엘지에너지솔루션': 'LG에너지솔루션',
  '엘지화학': 'LG화학',
  '엘지전자': 'LG전자'
};

const state = {
  market: loadPref('hbj-rmarket', 'all', ['all', 'kospi', 'kosdaq']),
  rankView: loadPref('hbj-rview', 'cap', ['cap', 'up', 'down', 'value']),
  flowView: loadPref('hbj-flow', 'private', ['private', 'pension', 'foreign']),
  newsView: loadPref('hbj-news', 'domestic', ['domestic', 'overseas']),
  query: '',
  rankShown: 40,
  theme: loadPref('hbj-theme', 'dark', ['dark', 'light'])
};

const cache = {
  quotes: {},
  quoteAt: 0,
  quoteError: false,
  kr: null,
  krError: '',
  krAt: 0,
  supply: null,
  supplyError: '',
  news: null,
  newsError: '',
  ecb: null
};
const inflight = {};
const inited = {};
let chartSymbol = 'FOREXCOM:SPXUSD';
let fxDir = 'usdkrw';
let fxManual = false;

function loadPref(key, fallback, allowed) {
  try {
    const v = localStorage.getItem(key);
    if (v && allowed.includes(v)) return v;
  } catch (e) { /* ignore */ }
  return fallback;
}
function savePref(key, value) {
  try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function shortName(desc, ticker) {
  if (!desc) return ticker || '';
  const name = desc.replace(/\s*(보통주|우선주|\d+우선주)$/u, '').trim() || ticker || desc;
  return NAME_ALIAS[name] || name;
}
function dirOf(n) {
  if (n == null || !Number.isFinite(n) || n === 0) return 'flat';
  return n > 0 ? 'up' : 'down';
}
function formatNum(n, digits) {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function formatPct(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
}
function formatCap(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  const jo = n / 1e12;
  if (jo >= 1) return (jo >= 100 ? jo.toFixed(0) : jo.toFixed(1)) + '조';
  const eok = n / 1e8;
  if (eok >= 1) return (eok >= 100 ? eok.toFixed(0) : eok.toFixed(1)) + '억';
  return Math.round(n).toLocaleString('ko-KR');
}
function formatWon(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e12) return sign + (abs / 1e12).toFixed(2) + '조';
  if (abs >= 1e8) return sign + (abs / 1e8).toFixed(abs >= 1e10 ? 0 : 1) + '억';
  if (abs >= 1e4) return sign + Math.round(abs / 1e4).toLocaleString('ko-KR') + '만';
  return sign + Math.round(abs).toLocaleString('ko-KR');
}
function priceDigits(price) {
  if (!Number.isFinite(price)) return 0;
  return Math.abs(price) >= 1000 ? 0 : 2;
}
function seoulTime(ts) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(ts));
}
function seoulStamp(value) {
  if (!value) return '';
  let raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)) raw = raw.replace(' ', 'T') + '+09:00';
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw)) raw += '+09:00';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return String(value).replace('T', ' ').slice(0, 16);
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(date);
}
function chartHref(code) {
  return 'https://finance.naver.com/item/main.naver?code=' + encodeURIComponent(code);
}

async function scan(market, payload) {
  let last;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch('https://scanner.tradingview.com/' + market + '/scan', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'text/plain' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      last = err;
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 600));
    }
  }
  throw last;
}

function toRow(entry) {
  const [ticker, description, close, change, cap, tradeValue, volume, indexes] = entry.d;
  const membership = (indexes || []).map(item => item && item.proname).filter(Boolean);
  return {
    symbol: entry.s,
    ticker: ticker || entry.s.split(':').pop(),
    name: shortName(description, ticker),
    close: typeof close === 'number' ? close : null,
    change: typeof change === 'number' ? change : null,
    cap: typeof cap === 'number' ? cap : null,
    tradeValue: typeof tradeValue === 'number' ? tradeValue : null,
    volume: typeof volume === 'number' ? volume : null,
    market: membership.includes('KRX:KOSDAQ') ? 'kosdaq' : membership.includes('KRX:KOSPI') ? 'kospi' : ''
  };
}

async function loadQuotes(force) {
  if (!force && cache.quoteAt && Date.now() - cache.quoteAt < 60000) return;
  if (!force && inflight.quotes) return inflight.quotes;
  inflight.quotes = (async () => {
    const groups = new Map();
    QUOTES.forEach(quote => {
      if (!groups.has(quote.market)) groups.set(quote.market, []);
      groups.get(quote.market).push(quote);
    });
    await Promise.all(Array.from(groups.entries()).map(async ([market, list]) => {
      try {
        const body = await scan(market, {
          symbols: { tickers: list.map(item => item.symbol), query: { types: [] } },
          columns: ['name', 'close', 'change', 'description']
        });
        const found = new Map((body.data || []).map(row => [row.s, row]));
        list.forEach(item => {
          const row = found.get(item.symbol);
          if (row && typeof row.d[1] === 'number') {
            cache.quotes[item.key] = { close: row.d[1], change: typeof row.d[2] === 'number' ? row.d[2] : null };
          } else if (!cache.quotes[item.key] || cache.quotes[item.key].error) {
            cache.quotes[item.key] = { error: true };
          }
        });
        renderQuotes();
        renderFx();
      } catch (err) {
        list.forEach(item => {
          if (!cache.quotes[item.key] || cache.quotes[item.key].error) cache.quotes[item.key] = { error: true };
        });
        renderQuotes();
      }
    }));
    cache.quoteAt = Date.now();
    cache.quoteError = QUOTES.every(item => cache.quotes[item.key] && cache.quotes[item.key].error);
    renderQuotes();
    renderFx();
    renderAsof();
  })().finally(() => { inflight.quotes = null; });
  return inflight.quotes;
}

async function loadKR(force) {
  if (!force && cache.kr && Date.now() - cache.krAt < 120000) return cache.kr;
  if (!force && inflight.kr) return inflight.kr;
  inflight.kr = (async () => {
    const rows = [];
    let total = Infinity;
    for (let start = 0; start < total && start < 4000; start += 1000) {
      const body = await scan('korea', {
        filter: STOCK_FILTER,
        columns: SCAN_COLS,
        sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
        options: { lang: 'ko' },
        range: [start, start + 1000]
      });
      total = body.totalCount || 0;
      const page = body.data || [];
      rows.push(...page.map(toRow));
      if (page.length < 1000) break;
    }
    cache.kr = rows.filter(row => row.cap > 0 && (row.market === 'kospi' || row.market === 'kosdaq'));
    cache.krError = '';
    cache.krAt = Date.now();
    return cache.kr;
  })().catch(err => {
    cache.krError = String(err && err.message || err);
    if (!cache.kr) throw err;
    return cache.kr;
  }).finally(() => { inflight.kr = null; });
  return inflight.kr;
}

async function loadJson(path, force) {
  const url = path + (force ? ('?t=' + Date.now()) : '');
  const res = await fetch(url, { cache: force ? 'no-store' : 'default' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function loadSupply(force) {
  if (!force && cache.supply) return cache.supply;
  if (!force && inflight.supply) return inflight.supply;
  inflight.supply = loadJson('./data/supply.json', force).then(body => {
    cache.supply = body;
    cache.supplyError = '';
    return body;
  }).catch(err => {
    cache.supplyError = String(err && err.message || err);
    if (!cache.supply) throw err;
    return cache.supply;
  }).finally(() => { inflight.supply = null; });
  return inflight.supply;
}

async function loadNews(force) {
  if (!force && cache.news) return cache.news;
  if (!force && inflight.news) return inflight.news;
  inflight.news = loadJson('./data/news.json', force).then(body => {
    cache.news = body;
    cache.newsError = '';
    return body;
  }).catch(err => {
    cache.newsError = String(err && err.message || err);
    if (!cache.news) throw err;
    return cache.news;
  }).finally(() => { inflight.news = null; });
  return inflight.news;
}

function marketRows() {
  const rows = cache.kr || [];
  if (state.market === 'all') return rows;
  return rows.filter(row => row.market === state.market);
}

function rankedRows() {
  const q = state.query.trim().toLowerCase();
  let rows = marketRows().slice();
  if (q) rows = rows.filter(row => (row.name + ' ' + row.ticker).toLowerCase().includes(q));
  if (state.rankView === 'up') {
    rows = rows.filter(row => row.change != null).sort((a, b) => (b.change || 0) - (a.change || 0));
  } else if (state.rankView === 'down') {
    rows = rows.filter(row => row.change != null).sort((a, b) => (a.change || 0) - (b.change || 0));
  } else if (state.rankView === 'value') {
    rows = rows.filter(row => row.tradeValue > 0).sort((a, b) => (b.tradeValue || 0) - (a.tradeValue || 0));
  } else {
    rows.sort((a, b) => (b.cap || 0) - (a.cap || 0));
  }
  return rows;
}

function rankMetric(row) {
  if (state.rankView === 'value') return formatWon(row.tradeValue);
  if (state.rankView === 'cap') return formatCap(row.cap);
  return formatCap(row.cap);
}
function rankMetricLabel() {
  if (state.rankView === 'value') return '거래대금';
  return '시가총액';
}

function rankItemHtml(row, index, metricLabel, metricValue) {
  const digits = priceDigits(row.close);
  return '<a class="rank-item" href="' + esc(chartHref(row.ticker)) + '" target="_blank" rel="noopener">' +
    '<span class="rk">' + (index + 1) + '</span>' +
    '<span class="nm"><b>' + esc(row.name) + '</b><small>' + esc(row.ticker) +
    (row.market ? ' · ' + row.market.toUpperCase() : '') + '</small></span>' +
    '<span class="px"><b>' + formatNum(row.close, digits) + '</b><em class="' + dirOf(row.change) + '">' + formatPct(row.change) + '</em></span>' +
    '<span class="mt"><small>' + esc(metricLabel) + '</small><b>' + metricValue + '</b></span>' +
    '</a>';
}

function renderHomeRank() {
  const root = $('#home-rank');
  if (!cache.kr) {
    root.innerHTML = '<p class="empty">' + (cache.krError ? '순위를 불러오지 못했습니다.' : '순위를 불러오는 중…') + '</p>';
    return;
  }
  const rows = cache.kr.slice().sort((a, b) => (b.cap || 0) - (a.cap || 0)).slice(0, 8);
  root.innerHTML = rows.map((row, index) => rankItemHtml(row, index, '시가총액', formatCap(row.cap))).join('') ||
    '<p class="empty">표시할 종목이 없습니다.</p>';
}

function renderRankPage() {
  $$('#rank-market [data-rmarket]').forEach(btn => btn.classList.toggle('on', btn.dataset.rmarket === state.market));
  $$('#rank-view [data-rview]').forEach(btn => btn.classList.toggle('on', btn.dataset.rview === state.rankView));
  const status = $('#rank-status');
  const list = $('#rank-list');
  const more = $('#rank-more');
  if (!cache.kr) {
    status.hidden = false;
    status.textContent = cache.krError ? '순위를 불러오지 못했습니다. 새로고침 해 주세요.' : '순위를 불러오는 중…';
    list.innerHTML = '';
    more.hidden = true;
    return;
  }
  const rows = rankedRows();
  const shown = rows.slice(0, state.rankShown);
  const titles = { cap: '시가총액 순위', up: '상승률 상위', down: '하락률 상위', value: '거래대금 상위' };
  status.hidden = false;
  status.textContent = titles[state.rankView] + ' · ' + rows.length + '종목' +
    (cache.krAt ? ' · ' + seoulTime(cache.krAt) + ' 기준' : '');
  $('#rank-asof').textContent = 'TradingView 공개 시세 · 지연될 수 있음';
  list.innerHTML = shown.map((row, index) => rankItemHtml(row, index, rankMetricLabel(), rankMetric(row))).join('') ||
    '<p class="empty">조건에 맞는 종목이 없습니다.</p>';
  more.hidden = rows.length <= state.rankShown;
}

function badgeHtml(block) {
  if (!block) return '';
  if (block.mode === 'realtime') return '<span class="badge live">실시간</span>';
  if (block.mode === 'previous' && block.date) return '<span class="badge prev">전일 기준 (' + esc(block.date) + ')</span>';
  if (block.mode === 'unavailable') return '<span class="badge wait">데이터 대기</span>';
  return '';
}

function renderFlow() {
  $$('#flow-view [data-flow]').forEach(btn => btn.classList.toggle('on', btn.dataset.flow === state.flowView));
  const meta = $('#flow-meta');
  const status = $('#flow-status');
  const list = $('#flow-list');
  const note = $('#flow-note');
  if (!cache.supply) {
    meta.innerHTML = '';
    status.hidden = false;
    status.textContent = cache.supplyError ? '수급 스냅샷을 불러오지 못했습니다. 새로고침 해 주세요.' : '수급을 불러오는 중…';
    list.innerHTML = '';
    note.textContent = '';
    return;
  }
  const block = (cache.supply.investors || {})[state.flowView] || {};
  const labels = { private: '사모펀드', pension: '연기금', foreign: '외국인' };
  meta.innerHTML = badgeHtml(block) +
    '<span class="mut">' + esc(labels[state.flowView]) + ' 매수 · 비율 = 순매수금액 ÷ 거래대금</span>' +
    (block.asOf ? '<span class="mut">기준 ' + esc(seoulStamp(block.asOf)) + ' KST</span>' : '');
  if (!block.ok || !(block.rows || []).length) {
    status.hidden = false;
    status.textContent = block.note || '표시할 수급 종목이 없습니다.';
    list.innerHTML = '';
    note.textContent = block.source ? ('출처: ' + block.source) : '';
    return;
  }
  status.hidden = true;
  list.innerHTML = block.rows.map((row, index) => {
    const digits = priceDigits(row.price);
    return '<a class="rank-item flow-item" href="' + esc(chartHref(row.code)) + '" target="_blank" rel="noopener">' +
      '<span class="rk">' + (index + 1) + '</span>' +
      '<span class="nm"><b>' + esc(row.name) + '</b><small>' + esc(row.code) +
      (row.market ? ' · ' + esc(row.market) : '') + '</small></span>' +
      '<span class="ratio"><b>' + (row.ratio == null ? '—' : row.ratio.toFixed(2) + '%') + '</b><small>거래대금 대비</small></span>' +
      '<span class="px"><b>' + formatNum(row.price, digits) + '</b><em class="' + dirOf(row.change) + '">' + formatPct(row.change) + '</em></span>' +
      '<span class="flow-sub"><span>순매수 ' + formatWon(row.netAmount) + '</span><span>거래대금 ' + formatWon(row.tradeValue) + '</span></span>' +
      '</a>';
  }).join('');
  note.textContent = (block.note || '') + (block.source ? ' 출처: ' + block.source + '.' : '') +
    ' 거래대금 ' + formatWon(cache.supply.minTradeValue) + ' 미만 종목은 비율 왜곡을 줄이려고 제외했습니다.';
}

function renderNews() {
  $$('#news-view [data-news]').forEach(btn => btn.classList.toggle('on', btn.dataset.news === state.newsView));
  const status = $('#news-status');
  const list = $('#news-list');
  if (!cache.news) {
    status.hidden = false;
    status.textContent = cache.newsError ? '뉴스를 불러오지 못했습니다. 새로고침 해 주세요.' : '뉴스를 불러오는 중…';
    list.innerHTML = '';
    return;
  }
  const rows = cache.news[state.newsView] || [];
  $('#news-asof').textContent = (cache.news.updatedAt ? seoulStamp(cache.news.updatedAt) + ' 갱신 · ' : '') +
    (cache.news.source || '네이버페이 증권');
  if (!rows.length) {
    status.hidden = false;
    status.textContent = '표시할 뉴스가 없습니다.';
    list.innerHTML = '';
    return;
  }
  status.hidden = true;
  list.innerHTML = rows.map(item =>
    '<a class="news-item" href="' + esc(item.url) + '" target="_blank" rel="noopener">' +
    '<span class="news-kicker"><em>' + esc(item.category || '') + '</em><span>' + esc(item.source || '') + '</span><span>' +
    esc(seoulStamp(item.time) || item.time || '') + '</span></span>' +
    '<b>' + esc(item.title) + '</b>' +
    (item.summary ? '<p>' + esc(item.summary) + '</p>' : '') +
    '<span class="news-open">원문 보기</span></a>'
  ).join('');
}

function renderQuotes() {
  const root = $('#quotes');
  root.innerHTML = QUOTES.map(item => {
    const data = cache.quotes[item.key];
    if (!data) {
      return '<button type="button" class="qcard wait" data-chart="' + esc(item.chart) + '"><div class="ql"><span>' +
        esc(item.label) + '</span><span>' + esc(item.sub) + '</span></div><div class="skel" style="margin-top:12px"></div><div class="qs">불러오는 중</div></button>';
    }
    if (data.error) {
      return '<button type="button" class="qcard err" data-chart="' + esc(item.chart) + '"><div class="ql"><span>' +
        esc(item.label) + '</span><span>' + esc(item.sub) + '</span></div><div class="qp">—</div><div class="qs">시세를 불러오지 못했습니다</div></button>';
    }
    const cls = dirOf(data.change);
    const arrow = data.change > 0 ? '▲ ' : data.change < 0 ? '▼ ' : '';
    const price = (item.prefix || '') + formatNum(data.close, item.digits) + (item.suffix || '');
    return '<button type="button" class="qcard ' + cls + '" data-chart="' + esc(item.chart) + '"><div class="ql"><span>' +
      esc(item.label) + '</span><span>' + esc(item.sub) + '</span></div><div class="qp">' + price +
      '</div><div class="qc ' + cls + '">' + arrow + formatPct(data.change) + '</div></button>';
  }).join('');
}
function renderAsof() {
  const bits = [];
  if (cache.quoteAt) bits.push('지수 ' + seoulTime(cache.quoteAt));
  if (cache.krAt) bits.push('랭킹 ' + seoulTime(cache.krAt));
  $('#asof').textContent = bits.length ? bits.join(' · ') + ' 갱신' : '시세를 불러오는 중';
}

function mountTV(id, widget, config) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'tradingview-widget-container';
  wrap.style.height = '100%';
  const inner = document.createElement('div');
  inner.className = 'tradingview-widget-container__widget';
  inner.style.height = '100%';
  wrap.appendChild(inner);
  const script = document.createElement('script');
  script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-' + widget + '.js';
  script.async = true;
  script.textContent = JSON.stringify(Object.assign({
    colorTheme: state.theme === 'light' ? 'light' : 'dark',
    isTransparent: true,
    locale: 'kr'
  }, config));
  wrap.appendChild(script);
  el.appendChild(wrap);
}
function themeChart() {
  return state.theme === 'light'
    ? { backgroundColor: '#ffffff', gridColor: 'rgba(15,23,42,0.06)' }
    : { backgroundColor: '#141b26', gridColor: 'rgba(255,255,255,0.06)' };
}

function mountHomeWidgets() {
  if (inited.homeWidgets) return;
  inited.homeWidgets = true;
  const now = Date.now();
  $('#kr-idx').innerHTML = [
    ['KOSPI', 'KOSPI'],
    ['KOSDAQ', 'KOSDAQ']
  ].map(([code, name]) => '<a href="https://finance.naver.com/sise/sise_index.naver?code=' + code + '" target="_blank" rel="noopener">' +
    name + ' <small>' + code + '</small><img alt="' + name + ' 차트" src="https://ssl.pstatic.net/imgfinance/chart/main/' + code + '.png?t=' + now + '"></a>').join('');
  const line = (title, symbol) => ({ s: symbol, d: title });
  mountTV('w-mo', 'market-overview', {
    dateRange: '1M', showChart: true, width: '100%', height: 460, showSymbolLogo: true,
    plotLineColorGrowing: '#ff4b5c', belowLineFillColorGrowing: 'rgba(255,75,92,0.12)',
    tabs: [
      { title: '미국', symbols: [line('S&P 500', 'FOREXCOM:SPXUSD'), line('나스닥 100', 'FOREXCOM:NSXUSD'), line('다우', 'FOREXCOM:DJI'), line('필라델피아 반도체', 'NASDAQ:SOX')] },
      { title: '아시아·유럽', symbols: [line('KOSPI', 'KRX:KOSPI'), line('니케이225', 'TVC:NI225'), line('항셍', 'TVC:HSI'), line('독일 DAX', 'XETR:DAX')] }
    ]
  });
  mountTV('w-fx', 'forex-cross-rates', { width: '100%', height: 360, currencies: ['KRW', 'USD', 'EUR', 'JPY', 'CNY', 'GBP'] });
  mountTV('w-cmd', 'market-quotes', {
    width: '100%', height: 360,
    symbolsGroups: [
      { name: '원자재', symbols: [{ name: 'TVC:GOLD', displayName: '금' }, { name: 'TVC:SILVER', displayName: '은' }, { name: 'TVC:USOIL', displayName: 'WTI' }, { name: 'TVC:UKOIL', displayName: '브렌트' }] },
      { name: '코인', symbols: [{ name: 'BITSTAMP:BTCUSD', displayName: '비트코인' }, { name: 'BITSTAMP:ETHUSD', displayName: '이더리움' }] }
    ]
  });
}
function mountTape() {
  mountTV('tape', 'ticker-tape', {
    symbols: [
      { proName: 'FOREXCOM:SPXUSD', title: 'S&P500' },
      { proName: 'FOREXCOM:NSXUSD', title: '나스닥100' },
      { proName: 'FOREXCOM:DJI', title: '다우' },
      { proName: 'FX_IDC:USDKRW', title: '원/달러' },
      { proName: 'TVC:GOLD', title: '금' },
      { proName: 'TVC:USOIL', title: 'WTI' },
      { proName: 'BITSTAMP:BTCUSD', title: '비트코인' },
      { proName: 'NASDAQ:NVDA', title: '엔비디아' }
    ],
    showSymbolLogo: true,
    displayMode: 'adaptive'
  });
}
function mountChart(symbol) {
  chartSymbol = symbol || chartSymbol;
  $$('#cchips .chip').forEach(btn => btn.classList.toggle('on', btn.dataset.s === chartSymbol));
  const colors = themeChart();
  mountTV('w-adv', 'advanced-chart', Object.assign({
    symbol: chartSymbol,
    interval: 'D',
    timezone: 'Asia/Seoul',
    style: '1',
    width: '100%',
    height: Math.max(480, window.innerHeight - 230),
    allow_symbol_change: true,
    withdateranges: true,
    hide_side_toolbar: window.innerWidth < 900,
    studies: ['STD;MA%Ribbon']
  }, colors));
}

function getWL() {
  try {
    const saved = JSON.parse(localStorage.getItem(WL_KEY) || 'null');
    if (Array.isArray(saved)) return saved.filter(item => typeof item === 'string' && item);
  } catch (e) { /* ignore */ }
  return DEFAULT_WL.slice();
}
function setWL(list) {
  localStorage.setItem(WL_KEY, JSON.stringify(list));
  renderWL();
}
function renderWL() {
  const list = getWL();
  const root = $('#wl');
  if (!root) return;
  if (!list.length) {
    root.innerHTML = '<p class="empty">관심종목을 추가해 보세요.</p>';
    return;
  }
  root.innerHTML = list.map((symbol, index) => '<article class="wl-item"><button type="button" class="x" data-remove="' + index + '" aria-label="삭제">✕</button><div id="wl' + index + '"></div></article>').join('');
  list.forEach((symbol, index) => {
    if (symbol.startsWith('KRX:') && /^\d{6}$/.test(symbol.slice(4))) {
      const code = symbol.slice(4);
      const name = KRX_NAMES[code] || code;
      $('#wl' + index).innerHTML = '<a class="kr-link" href="https://finance.naver.com/item/main.naver?code=' + code + '" target="_blank" rel="noopener"><b>' +
        esc(name) + '</b> <small class="mut">' + code + '</small><img alt="" src="https://ssl.pstatic.net/imgfinance/chart/item/area/month3/' + code + '.png?t=' + Date.now() + '"></a>';
    } else {
      mountTV('wl' + index, 'mini-symbol-overview', {
        symbol,
        width: '100%',
        height: 180,
        dateRange: '1M',
        trendLineColor: '#e7c36a',
        underLineColor: 'rgba(231,195,106,0.15)'
      });
    }
  });
  $$('#sugg .chip').forEach(btn => {
    const has = list.includes(btn.dataset.s);
    btn.classList.toggle('on', has);
    btn.textContent = (has ? '✓ ' : '+ ') + btn.dataset.n;
  });
}
function initWL() {
  $('#sugg').innerHTML = SUGGEST.map(([name, symbol]) => '<button type="button" class="chip" data-s="' + symbol + '" data-n="' + esc(name) + '">+ ' + esc(name) + '</button>').join('');
  renderWL();
}

function num(form, name) {
  const value = parseFloat(form.elements[name].value);
  return Number.isFinite(value) ? value : NaN;
}
function renderReturn() {
  const form = $('#calc-return');
  const out = $('#return-out');
  const buy = num(form, 'buy');
  const sell = num(form, 'sell');
  const qty = num(form, 'qty');
  const cost = num(form, 'cost');
  if (!(buy > 0) || !(sell >= 0) || !(qty > 0)) {
    out.innerHTML = '<span class="mut">값을 입력하면 계산됩니다.</span>';
    return;
  }
  const fee = Number.isFinite(cost) && cost > 0 ? cost : 0;
  const profit = (sell - buy) * qty - fee;
  const base = buy * qty;
  const pct = base > 0 ? profit / base * 100 : null;
  const digits = Math.abs(profit) >= 1000 ? 0 : 2;
  out.innerHTML = '<span class="mut">손익</span><b class="' + dirOf(profit) + '">' + formatNum(profit, digits) + '</b><span>수익률 <b class="' +
    dirOf(pct) + '">' + formatPct(pct) + '</b> · 매수금액 ' + formatNum(base, Math.abs(base) >= 1000 ? 0 : 2) + '</span>';
}
function renderAvg() {
  const form = $('#calc-avg');
  const out = $('#avg-out');
  const q1 = num(form, 'q1');
  const p1 = num(form, 'p1');
  const q2 = num(form, 'q2');
  const p2 = num(form, 'p2');
  if (!(q1 > 0) || !(p1 > 0) || !(q2 > 0) || !(p2 > 0)) {
    out.innerHTML = '<span class="mut">보유분과 추가분을 입력하세요.</span>';
    return;
  }
  const qty = q1 + q2;
  const total = q1 * p1 + q2 * p2;
  const avgDigits = total / qty >= 1000 ? 0 : 2;
  out.innerHTML = '<span class="mut">새 평단</span><b>' + formatNum(total / qty, avgDigits) + '</b><span>수량 ' + formatNum(qty, 2) + ' · 총액 ' + formatNum(total, total >= 1000 ? 0 : 2) + '</span>';
}
function fxRate() {
  if (fxManual) {
    const typed = parseFloat($('#calc-fx').elements.rate.value);
    return Number.isFinite(typed) && typed > 0 ? { rate: typed, source: '직접 입력' } : null;
  }
  const live = cache.quotes.usdkrw;
  if (live && !live.error && live.close > 0) return { rate: live.close, source: 'TradingView FX_IDC · ' + (cache.quoteAt ? seoulTime(cache.quoteAt) : '') };
  if (cache.ecb && cache.ecb.rate > 0) return { rate: cache.ecb.rate, source: 'ECB ' + cache.ecb.date + ' (Frankfurter)' };
  return null;
}
function renderFx() {
  const info = fxRate();
  const src = $('#fx-src');
  const out = $('#fx-out');
  const input = $('#calc-fx').elements.rate;
  if (!fxManual && info) input.value = String(Math.round(info.rate * 100) / 100);
  if (!info) {
    src.textContent = cache.quoteAt ? '환율을 불러오지 못했습니다. 환율을 직접 입력하면 그 값으로 계산합니다.' : '환율을 불러오는 중';
    out.innerHTML = '<span class="mut">환율이 없으면 숫자를 보여 주지 않습니다.</span>';
    return;
  }
  src.textContent = '기준 환율 ' + formatNum(info.rate, 2) + ' · ' + info.source;
  const amount = num($('#calc-fx'), 'amount');
  if (!(amount >= 0) || $('#calc-fx').elements.amount.value === '') {
    out.innerHTML = '<span class="mut">금액을 입력하세요.</span>';
    return;
  }
  const value = fxDir === 'usdkrw' ? amount * info.rate : amount / info.rate;
  const unit = fxDir === 'usdkrw' ? '원' : '달러';
  out.innerHTML = '<span class="mut">환산</span><b>' + formatNum(value, fxDir === 'usdkrw' ? 0 : 2) + ' ' + unit + '</b>';
}
async function loadEcb() {
  try {
    const res = await fetch('https://api.frankfurter.dev/v1/latest?from=USD&to=KRW');
    if (!res.ok) return;
    const body = await res.json();
    if (body && body.rates && typeof body.rates.KRW === 'number') {
      cache.ecb = { rate: body.rates.KRW, date: body.date || '' };
      renderFx();
    }
  } catch (e) { /* optional reference rate */ }
}

function renderAll() {
  renderHomeRank();
  renderRankPage();
  renderFlow();
  renderNews();
  renderAsof();
  const themeBtn = $('#theme');
  themeBtn.textContent = state.theme === 'dark' ? '라이트' : '다크';
  themeBtn.setAttribute('aria-label', state.theme === 'dark' ? '라이트 모드' : '다크 모드');
  themeBtn.setAttribute('aria-pressed', state.theme === 'light' ? 'true' : 'false');
}

function show(tab, push) {
  if (tab === 'more') { $('#sheet').hidden = false; return; }
  if (tab === 'map') tab = 'rank';
  if (!document.getElementById('p-' + tab)) return;
  $('#sheet').hidden = true;
  $$('.page').forEach(page => page.classList.toggle('on', page.id === 'p-' + tab));
  const moreOn = tab === 'cal' || tab === 'wl' || tab === 'calc' || tab === 'chart';
  $$('[data-go]').forEach(btn => btn.classList.toggle('on', btn.dataset.go === tab || (moreOn && btn.dataset.go === 'more')));
  if (push !== false && location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  if (!inited[tab]) {
    inited[tab] = true;
    if (tab === 'home') mountHomeWidgets();
    if (tab === 'chart') {
      $('#cchips').innerHTML = CHARTS.map(([name, symbol]) => '<button type="button" class="chip" data-s="' + symbol + '">' + esc(name) + '</button>').join('');
      mountChart(chartSymbol);
    }
    if (tab === 'cal') {
      mountTV('w-cal', 'events', { width: '100%', height: 640, importanceFilter: '0,1', countryFilter: 'us,kr,cn,jp' });
      mountTV('w-ta', 'technical-analysis', { interval: '1D', width: '100%', height: 450, symbol: 'NASDAQ:NVDA', showIntervalTabs: true });
    }
    if (tab === 'wl') initWL();
  }
  if (tab === 'rank') renderRankPage();
  if (tab === 'flow') renderFlow();
  if (tab === 'news') renderNews();
  window.scrollTo(0, 0);
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  savePref('hbj-theme', theme);
  $('#theme-color').setAttribute('content', theme === 'light' ? '#e7edf5' : '#080b10');
  inited.homeWidgets = false;
  if ($('#p-home').classList.contains('on')) mountHomeWidgets();
  if (inited.chart) mountChart(chartSymbol);
  if (inited.cal) {
    inited.cal = false;
    if ($('#p-cal').classList.contains('on')) {
      inited.cal = true;
      mountTV('w-cal', 'events', { width: '100%', height: 640, importanceFilter: '0,1', countryFilter: 'us,kr,cn,jp' });
      mountTV('w-ta', 'technical-analysis', { interval: '1D', width: '100%', height: 450, symbol: 'NASDAQ:NVDA', showIntervalTabs: true });
    }
  }
  if (inited.wl && $('#p-wl').classList.contains('on')) renderWL();
  mountTape();
  renderAll();
}

function openChart(symbol) {
  chartSymbol = symbol;
  if (!inited.chart) show('chart');
  else { show('chart'); mountChart(symbol); }
}

async function refreshAll(force) {
  const btn = $('#refresh');
  btn.setAttribute('aria-busy', 'true');
  btn.textContent = '갱신 중';
  await Promise.allSettled([loadQuotes(force), loadKR(force), loadSupply(force), loadNews(force)]);
  renderAll();
  btn.removeAttribute('aria-busy');
  btn.textContent = '새로고침';
}

function tickClock() {
  $('#clock').textContent = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date());
}

function bind() {
  document.body.addEventListener('click', event => {
    const go = event.target.closest('[data-go]');
    if (go) {
      if (go.dataset.rank) {
        state.rankView = go.dataset.rank;
        state.rankShown = 40;
        savePref('hbj-rview', state.rankView);
      }
      if (go.dataset.flow) {
        state.flowView = go.dataset.flow;
        savePref('hbj-flow', state.flowView);
      }
      show(go.dataset.go);
      return;
    }
    const market = event.target.closest('[data-rmarket]');
    if (market) {
      state.market = market.dataset.rmarket;
      state.rankShown = 40;
      savePref('hbj-rmarket', state.market);
      renderRankPage();
      return;
    }
    const view = event.target.closest('[data-rview]');
    if (view) {
      state.rankView = view.dataset.rview;
      state.rankShown = 40;
      savePref('hbj-rview', state.rankView);
      renderRankPage();
      return;
    }
    const flow = event.target.closest('#flow-view [data-flow]');
    if (flow) {
      state.flowView = flow.dataset.flow;
      savePref('hbj-flow', state.flowView);
      renderFlow();
      return;
    }
    const news = event.target.closest('[data-news]');
    if (news) {
      state.newsView = news.dataset.news;
      savePref('hbj-news', state.newsView);
      renderNews();
      return;
    }
    const chartBtn = event.target.closest('[data-chart]');
    if (chartBtn) { openChart(chartBtn.dataset.chart); return; }
    const chip = event.target.closest('#cchips .chip');
    if (chip) { mountChart(chip.dataset.s); return; }
    const addChip = event.target.closest('#sugg .chip');
    if (addChip) {
      const list = getWL();
      if (!list.includes(addChip.dataset.s)) setWL(list.concat(addChip.dataset.s));
      else setWL(list.filter(item => item !== addChip.dataset.s));
      return;
    }
    const remove = event.target.closest('[data-remove]');
    if (remove) {
      const list = getWL();
      list.splice(Number(remove.dataset.remove), 1);
      setWL(list);
    }
  });

  $('#refresh').addEventListener('click', () => refreshAll(true));
  $('#theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('#sheet').addEventListener('click', event => { if (event.target.id === 'sheet') $('#sheet').hidden = true; });
  $('#sheet-close').addEventListener('click', () => { $('#sheet').hidden = true; });
  $('#rank-more').addEventListener('click', () => { state.rankShown += 40; renderRankPage(); });
  $('#rank-q').addEventListener('input', () => { state.query = $('#rank-q').value; state.rankShown = 40; renderRankPage(); });
  $('#addb').addEventListener('click', () => {
    const raw = $('#sym').value.trim().toUpperCase();
    const err = $('#sym-err');
    let symbol = raw;
    if (/^\d{6}$/.test(raw)) symbol = 'KRX:' + raw;
    if (!symbol || !symbol.includes(':')) {
      err.hidden = false;
      err.textContent = '거래소:종목 형식으로 입력해 주세요. 예: NASDAQ:AAPL';
      return;
    }
    err.hidden = true;
    const list = getWL();
    if (!list.includes(symbol)) setWL(list.concat(symbol));
    $('#sym').value = '';
  });
  $('#calc-return').addEventListener('input', renderReturn);
  $('#calc-avg').addEventListener('input', renderAvg);
  $('#calc-fx').addEventListener('input', event => {
    if (event.target.name === 'rate') fxManual = event.target.value.trim() !== '';
    renderFx();
  });
  $('#calc-fx').addEventListener('click', event => {
    const dir = event.target.closest('[data-dir]');
    if (!dir) return;
    fxDir = dir.dataset.dir;
    $$('#calc-fx [data-dir]').forEach(btn => btn.classList.toggle('on', btn === dir));
    renderFx();
  });
  $('#calc-return').addEventListener('submit', event => event.preventDefault());
  $('#calc-avg').addEventListener('submit', event => event.preventDefault());
  $('#calc-fx').addEventListener('submit', event => event.preventDefault());

  window.addEventListener('hashchange', () => {
    const tab = location.hash.slice(1);
    if (tab === 'map' || document.getElementById('p-' + tab)) show(tab === 'map' ? 'rank' : tab, false);
  });
}

function boot() {
  document.documentElement.dataset.theme = state.theme;
  $('#theme-color').setAttribute('content', state.theme === 'light' ? '#e7edf5' : '#080b10');
  bind();
  tickClock();
  setInterval(tickClock, 30000);
  renderQuotes();
  renderAll();
  mountTape();
  const hash = location.hash.slice(1);
  const start = hash === 'map' ? 'rank' : (hash && document.getElementById('p-' + hash) ? hash : 'home');
  show(start, false);
  refreshAll(false);
  loadEcb();
  setInterval(() => { if (document.visibilityState === 'visible') refreshAll(false); }, 180000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && cache.quoteAt && Date.now() - cache.quoteAt > 60000) refreshAll(false);
  });

  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    $('#install').style.display = 'inline-flex';
  });
  $('#install').addEventListener('click', () => { if (deferredPrompt) deferredPrompt.prompt(); });

  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had || reloaded) return;
      reloaded = true;
      location.reload();
    });
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

boot();
