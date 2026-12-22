export async function openFamilyItem(uri: string, locator?: string, inTab = false): Promise<boolean> {
  const gestures = (window as unknown as { hoardGestures?: { openMode?: () => string; arrive?: (answer: unknown) => unknown } }).hoardGestures;
  const tab = inTab ? window.open('', '_blank') : null;
  if (tab) tab.opener = null;
  try {
    const response = await fetch('/api/family/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hoard-Request': '1' },
      body: JSON.stringify({ uri, locator, start: true, mode: inTab ? 'browser' : gestures?.openMode?.() ?? 'window' }),
    });
    const target = await response.json();
    if (!response.ok || !target.ok) throw new Error('Could not open family item.');
    // A phone, or a computer that is not the Hub's, has no window to bring: the page goes there itself (hoardGestures.arrive).
    if (target.url && !inTab && !target.opened && gestures?.arrive) gestures.arrive(target);
    else if (target.url && (inTab || !target.opened)) (tab ?? window).location.assign(target.url);
    return true;
  } catch {
    tab?.close();
    return false;
  }
}
