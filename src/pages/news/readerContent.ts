import DOMPurify from 'dompurify';

function articleUrl(value: string | null, base: string) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

export function readerContent(html: string, base: string, cover: string | null) {
  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: 'p div section h2 h3 h4 ul ol li strong em b i u sub sup blockquote pre code br hr a figure figcaption img table tr th td thead tbody'.split(' '),
    ALLOWED_ATTR: ['href', 'src', 'alt', 'lang', 'dir'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  });
  for (const link of fragment.querySelectorAll('a')) {
    const url = articleUrl(link.getAttribute('href'), base);
    if (!url) {
      link.replaceWith(...link.childNodes);
      continue;
    }
    link.href = url.href;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
  }
  for (const image of fragment.querySelectorAll('img')) {
    const url = articleUrl(image.getAttribute('src'), base);
    if (!url || url.href === cover) {
      image.remove();
      continue;
    }
    url.protocol = 'https:';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.alt ||= '';
    image.src = url.href;
  }
  if (!fragment.textContent?.trim()) return null;
  const container = document.createElement('div');
  container.append(fragment);
  return container.innerHTML;
}
