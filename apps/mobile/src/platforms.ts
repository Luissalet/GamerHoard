// The platforms a game is owned on, and their names as people write them.
const NAMES: Record<string, string> = {
  pc: 'PC', playstation5: 'PlayStation 5', playstation4: 'PlayStation 4', playstation3: 'PlayStation 3',
  'xbox-series-x': 'Xbox Series X|S', 'xbox-one': 'Xbox One', xbox360: 'Xbox 360',
  'nintendo-switch': 'Nintendo Switch', 'nintendo-switch-2': 'Switch 2', ios: 'iOS', android: 'Android',
  macos: 'macOS', linux: 'Linux',
};
export const prettyPlat = (slug: string) => NAMES[slug] ?? slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
export const ownedOn = (game: { owned_platforms?: string | null }): string[] => {
  try { const list = JSON.parse(game.owned_platforms || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
};
