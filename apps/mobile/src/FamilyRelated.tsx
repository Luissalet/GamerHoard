// «Related across the family» on the game page: the shared <hoard-related> element, served by the local web server
// (/api/family/related.js) and fed with the game's URI only. The server builds the question itself from the stored
// title (server/family.mjs), so the page sends no text. Web with the local library only: the other backends have no
// such server, and native has no custom elements.
import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { BACKEND } from './lib/backend';
import { space } from './theme';

export const RELATED_SCRIPT = '/api/family/related.js';
export const RELATED_TAG = 'hoard-related';

/** The URI the element asks about. The page knows the game by its number; the server resolves it to the library game. */
export const gameUri = (id: number | string) => `hoard://gamerhoard/game/${encodeURIComponent(String(id))}`;

function loadRelatedElement() {
  const doc = (globalThis as any).document;
  if (!doc || (globalThis as any).customElements?.get(RELATED_TAG)) return;
  if (doc.querySelector(`script[src="${RELATED_SCRIPT}"]`)) return;
  const script = doc.createElement('script');
  script.type = 'module';
  script.src = RELATED_SCRIPT;
  doc.head.append(script);
}

export function FamilyRelated({ gameId, lang }: { gameId: number; lang?: string }) {
  const on = Platform.OS === 'web' && BACKEND === 'localapi';
  useEffect(() => { if (on) loadRelatedElement(); }, [on]);
  if (!on) return null;
  return (
    <View style={{ paddingHorizontal: space(4), marginTop: space(5) }}>
      {React.createElement(RELATED_TAG, { uri: gameUri(gameId), lang: String(lang || '').startsWith('es') ? 'es' : 'en', limit: '6' })}
    </View>
  );
}
