export const ACEMUSIC_DEFAULT_URLS = {
  create: 'https://acemusic.ai/create/',
  home: 'https://acemusic.ai/',
  signup: 'https://acemusic.ai/signup/?next=%2Fcreate%2F',
} as const;

/**
 * Validates that a URL entered into the in-app acemusic.ai window stays strictly
 * on HTTPS acemusic.ai (or a direct subdomain) without embedded credentials.
 */
export function sanitizeAceMusicPageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (candidate.startsWith('/')) {
    candidate = `https://acemusic.ai${candidate}`;
  } else if (!/^https?:\/\//i.test(candidate)) {
    if (/^(www\.)?acemusic\.ai(\/|$)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'acemusic.ai' && !host.endsWith('.acemusic.ai')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildLinuxAceMusicWindowCommand(targetUrl: string): string {
  const safe = sanitizeAceMusicPageUrl(targetUrl) || ACEMUSIC_DEFAULT_URLS.create;
  return `google-chrome --app="${safe}" --class=acemusic-window`;
}

export function buildLinuxAceMusicDesktopEntry(targetUrl: string): string {
  const safe = sanitizeAceMusicPageUrl(targetUrl) || ACEMUSIC_DEFAULT_URLS.create;
  return `[Desktop Entry]
Name=acemusic.ai Window (AIO Studio)
Comment=Standalone acemusic.ai workspace window for AIO Studio
Exec=sh -c 'which google-chrome >/dev/null 2>&1 && exec google-chrome --app="${safe}" --class=acemusic-window || exec chromium --app="${safe}" --class=acemusic-window'
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;
Icon=audio-x-generic
StartupWMClass=acemusic-window
`;
}
