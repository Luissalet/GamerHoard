import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BACKEND } from './lib/backend';
import { openFamilyItem } from './familyOpen';
import { colors, font, space } from './theme';

const linkStyle = { ...font.body, color: colors.accent, fontWeight: '700' as const };
const RELATED_SCRIPT = '/api/family/related.js';
const LINKS_SCRIPT = '/api/family/uri-links.js';
export const familyWeb = Platform.OS === 'web' && BACKEND === 'localapi';

function loadScript(src: string) {
  if (document.querySelector('script[src="' + src + '"]')) return;
  const script = document.createElement('script');
  script.type = 'module';
  script.src = src;
  script.addEventListener('error', () => script.remove(), { once: true });
  document.head.append(script);
}

export const gameUri = (id: number | string) => 'hoard://gamerhoard/game/' + encodeURIComponent(String(id));

type RelatedElement = HTMLElement & { state?: string; data?: { items?: unknown[]; reason?: string } };
export function focusSection(element: HTMLElement) {
  element.scrollIntoView({
    block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
  element.focus({ preventScroll: true });
}

/** Mark a successful arrival on the element itself and announce its title once. */
export function FamilyArrival({ active, title, children }: React.PropsWithChildren<{ active: boolean; title?: string }>) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();
  useEffect(() => {
    const element = ref.current;
    if (!active || !title || !element) return;
    element.setAttribute('data-hoard-arrived', '');
    element.style.outline = '2px solid ' + colors.accent;
    element.style.outlineOffset = '-2px';
    focusSection(element);
    const clear = () => {
      element.removeAttribute('data-hoard-arrived');
      element.style.removeProperty('outline');
      element.style.removeProperty('outline-offset');
    };
    const timer = window.setTimeout(clear, 4000);
    return () => { window.clearTimeout(timer); clear(); };
  }, [active, title]);
  if (!familyWeb || !active) return children;
  return React.createElement('div', { ref, tabIndex: -1 }, children,
    React.createElement('span', {
      role: 'status',
      style: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' },
    }, title ? t('family.arrived', { title }) : ''));
}

export function FamilyNotice({ message, onBack, onRetry }: { message: string; onBack: () => void; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ padding: space(4), gap: space(2), alignItems: 'center', backgroundColor: colors.bg }}>
      <Text accessibilityRole="alert" style={font.h2}>{message}</Text>
      {onRetry && <Pressable accessibilityRole="button" onPress={onRetry}><Text style={linkStyle}>{t('common.retry')}</Text></Pressable>}
      <Pressable accessibilityRole="button" onPress={onBack}><Text style={linkStyle}>{t('family.back')}</Text></Pressable>
    </View>
  );
}

export function FamilyText({ children }: { children: string }) {
  const { i18n } = useTranslation();
  useEffect(() => { if (familyWeb) loadScript(LINKS_SCRIPT); }, []);
  return familyWeb
    ? React.createElement('hoard-links', { lang: i18n.language, style: { display: 'block', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' } }, children)
    : children;
}

export function RelatedJump({ count, panel }: { count: number | null; panel: React.RefObject<HTMLElement | null> }) {
  const { t } = useTranslation();
  if (!familyWeb) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => { if (panel.current) focusSection(panel.current); }} style={{ alignSelf: 'flex-start', marginTop: space(2) }}>
      <Text style={linkStyle}>{count ? t('family.relatedCount', { count }) : t('family.related')}</Text>
    </Pressable>
  );
}

export function FamilyRelated({ uri, panel, onCount }: {
  uri: string; panel: React.RefObject<HTMLElement | null>; onCount: (count: number | null) => void;
}) {
  const ref = useRef<RelatedElement>(null);
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    loadScript(RELATED_SCRIPT);
    loadScript(LINKS_SCRIPT);
    let timer: number | undefined;
    const status = (text: string) => {
      const node = element.shadowRoot?.querySelector('.status');
      if (node) node.textContent = text;
    };
    const sync = () => {
      window.clearTimeout(timer);
      onCount(element.data?.items?.length ?? null);
      if (element.state === 'loading') {
        timer = window.setTimeout(() => status(t('family.slow')), 1500);
      } else if (element.state === 'unavailable') {
        const node = element.shadowRoot?.querySelector('.note');
        const key = element.data?.reason === 'memory_unavailable' ? 'family.stopped' : 'family.error';
        if (node) node.textContent = t(key);
      }
    };
    // Use the same Hub action for mouse and keyboard activation.
    const open = (event: MouseEvent) => {
      const link = event.composedPath().find((node): node is HTMLAnchorElement =>
        node instanceof HTMLAnchorElement && Boolean(node.dataset.uri));
      if (!link || (event.button !== 0 && event.button !== 1)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const uri = link.dataset.uri!;
      const item = (element.data?.items as { uri: string; locator?: string }[] | undefined)?.find((result) => result.uri === uri);
      link.setAttribute('aria-busy', 'true');
      void openFamilyItem(uri, item?.locator, event.ctrlKey || event.metaKey || event.button === 1).then((opened) => {
        link.removeAttribute('aria-busy');
        if (!opened) status(t('family.openError'));
      });
    };
    element.addEventListener('hoard-related-state', sync);
    element.addEventListener('click', open, true);
    element.addEventListener('auxclick', open, true);
    sync();
    return () => {
      window.clearTimeout(timer);
      element.removeEventListener('hoard-related-state', sync);
      element.removeEventListener('click', open, true);
      element.removeEventListener('auxclick', open, true);
      onCount(null);
    };
  }, [uri, lang, onCount, t]);
  if (!familyWeb) return null;
  return (
    <View style={{ paddingHorizontal: space(4), marginTop: space(5), marginBottom: 72 }}>
      {React.createElement('div', { ref: panel, tabIndex: -1 },
        React.createElement('hoard-related', { ref, uri, lang, limit: '6' }))}
    </View>
  );
}
