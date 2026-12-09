export async function openFamilyItem(uri: string, locator?: string, inTab = false): Promise<boolean> {
  const tab = inTab ? window.open('', '_blank') : null;
  if (tab) tab.opener = null;
  try {
    const response = await fetch('/api/family/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hoard-Request': '1' },
      body: JSON.stringify({ uri, locator, start: true, mode: inTab ? 'browser' : 'window' }),
    });
    const target = await response.json();
    if (!response.ok || !target.ok) throw new Error('Could not open family item.');
    if (target.url && (inTab || !target.opened)) (tab ?? window).location.assign(target.url);
    return true;
  } catch {
    tab?.close();
    return false;
  }
}
