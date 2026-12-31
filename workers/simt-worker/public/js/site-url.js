const SITE_ROOT = new URL('../', import.meta.url);

/** Resolve a public asset from the folder that contains the page, including a GitHub Pages subdirectory. */
export function siteUrl(relPath) {
  return new URL(String(relPath || '').replace(/^\/+/, ''), SITE_ROOT).href;
}
