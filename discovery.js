/* Runs only in the user-selected tab. No network requests or writes. */
function discoverPage() {
  const here = new URL(location.href);
  if (!/^https?:$/.test(here.protocol)) return { source: here.href, title: document.title, rows: [], note: 'Open a public blog or archive page and click the extension.' };
  const host = here.hostname.replace(/^www\./i, '');
  const text = (value) => String(value ?? '').replace(/\s+/g,' ').trim().slice(0, 500);
  const safe = (value) => {
    try { const u = new URL(value, here.href); if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.hostname.replace(/^www\./i,'') !== host) return null; u.hash = ''; return u; } catch { return null; }
  };
  const generic = /^(?:read(?: more| article| post)?|continue reading|learn more|view(?: post| article| all)?|more|next|previous|home|blog|archive|archives|articles|posts|about|contact|subscribe|sign in|log in|menu|click here|privacy(?: policy)?|terms(?: of service)?|[\d\s←→«»]+)$/i;
  const ignored = /\/(?:tags?|categor(?:y|ies)|topics?|authors?|page|search|feed|rss|atom|login|signup|privacy|terms|wp-admin|wp-content|assets|images?)(?:\/|$)/i;
  const articlePath = (u) => {
    const p = u.pathname.replace(/\/+$/,'');
    return /\/(?:19|20)\d{2}\/\d{1,2}(?:\/\d{1,2})?\/[^/]+/i.test(p)
      || /\/(?:blog|posts?|articles?|essays?|writing|notes?|stories|news|journal)\/[^/]+/i.test(p)
      || /\/(?:p)\/[^/]+/i.test(p);
  };
  function dateIn(el) {
    if (!el) return '';
    const time = el.querySelector('time[datetime], time');
    const d = text(time?.getAttribute('datetime') || time?.textContent);
    if (d) return d;
    const match = el.querySelector('[itemprop="datePublished"], .date, .post-date, .published, .publish-date, .article-date, .entry-date, .text-muted, [class*="publish-date"], [class*="post-date"]');
    return text(match?.getAttribute('content') || match?.getAttribute('datetime') || match?.textContent);
  }
  function metadataDate() {
    return text(document.querySelector('meta[property="article:published_time"],meta[name="datePublished"],meta[name="pubdate"],meta[itemprop="datePublished"]')?.content) || dateIn(document.querySelector('article header, main article, article, main header'));
  }
  const found = new Map();
  function add(raw, url, date, score) {
    if (!url || url.pathname==='/' || ignored.test(url.pathname) || /\.(?:pdf|zip|png|jpe?g|svg|webp|xml|json|mp[34])$/i.test(url.pathname)) return;
    const title = text(raw);
    if (!title || title.length < 4 || generic.test(title)) return;
    const key = url.href, old = found.get(key);
    if (!old || score > old.score || (!old.date && date)) {
      found.set(key, {title: score > (old?.score||0) || !old ? title : old.title, url:key, date:date||old?.date||'', score:Math.max(score,old?.score||0)});
    }
  }
  const links = [...document.querySelectorAll('a[href]')].slice(0,20000);
  for (const a of links) {
    const url = safe(a.getAttribute('href')); if (!url) continue;
    if (a.closest('nav, footer, [role="navigation"]')) continue;
    const own = a.querySelector('h1,h2,h3,h4');
    const parentHeading = a.closest('h1,h2,h3,h4');
    const card = a.closest('article, li, [class*="post-card"], [class*="article-card"], [class*="blog-card"], [class*="post-item"], [class*="article-item"], [class*="post-archive"], [class*="entry"], [class*="archive-item"]');
    const cardHeading = card?.querySelector('h1,h2,h3,h4,[class*="post-title"],[class*="article-title"]');
    const isHeading = !!(own || parentHeading || /(?:post|article|entry)[-_ ]?title|title[-_ ]?archive/i.test(a.className || ''));
    const inList = !!(card && card.matches('article, [class*="post-"],[class*="article-"],[class*="blog-"],[class*="entry"],[class*="archive-"]'));
    // WordPress archive cards often contain the full post body. Only accept
    // links from a heading/title or an explicit read-more control there;
    // body links include sharing, author, tag, and unrelated references.
    const wordPressBodyLink = !!(a.closest('article') && !isHeading && !a.closest('header, .entry-header, .post-header, .entry-title, .post-title, [class*="read-more"], [class*="continue"]'));
    if (wordPressBodyLink) continue;
    if (!articlePath(url) && !isHeading && !inList) continue;
    let title = text(own?.textContent || a.getAttribute('aria-label') || a.textContent || a.getAttribute('title'));
    if ((!title || generic.test(title)) && cardHeading) title = text(cardHeading.textContent);
    const date = dateIn(card) || dateIn(a.parentElement);
    add(title,url,date,(isHeading?4:0)+(inList?2:0)+(articlePath(url)?2:0)+(date?1:0));
  }
  const current = safe(document.querySelector('link[rel="canonical"]')?.href || here.href);
  const currentTitle = text(document.querySelector('meta[property="og:title"]')?.content || document.querySelector('article h1, main h1')?.textContent || document.title);
  const currentDate = metadataDate();
  if (current && currentDate && (document.querySelector('article') || document.querySelector('meta[property="article:published_time"]') || articlePath(current))) add(currentTitle,current,currentDate,10);
  const rows = [...found.values()].slice(0,3000).map(({title,url,date})=>({title,url,date}));
  return {source:here.href,title:text(document.title)||host,host,rows, note:rows.length ? 'Candidates from this page only — review before saving. Other archive pages may contain more.' : 'No clear article links found. Open the blog’s archive page and try again.'};
}
