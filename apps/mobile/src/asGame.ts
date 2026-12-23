import { Platform } from 'react-native';

/** What the family gestures (Space, Ctrl K, tray, long press) see on the web: data-hoard-* attributes on a row or card. */
export const asThing = (kind: string, id: string | number, title: string, uri?: string | null): object => ({
  dataSet: { hoardThing: uri || 'hoard://gamerhoard/' + kind + '/' + encodeURIComponent(String(id)), hoardType: kind, hoardTitle: title },
});
export const asGame = (id: string | number, title: string, uri?: string | null): object => asThing('game', id, title, uri);

/** A card with its own long press keeps it: the shared one, which would open on top of it, is called off. */
export const ownLongPress = (run?: () => void) => run && (() => {
  if (Platform.OS === 'web') document.dispatchEvent(new Event('touchcancel'));
  run();
});
