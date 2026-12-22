// GamerHoard design tokens. The local web client takes them from the family theme (hoard-theme.css), so dark and light follow it;
// the native app and the cloud build keep their own: dark, with cyan and violet.
import { Platform } from 'react-native';
import { BACKEND } from './lib/backend';

export const web = Platform.OS === 'web' && BACKEND === 'localapi';
const tone = (name: string, own: string) => (web ? `var(--hoard-${name})` : own);

export const colors = {
  bg: tone('base', '#0A0A0F'),
  surface: tone('alza', '#15151E'),
  surfaceAlt: tone('campo', '#1F1F2B'),
  border: tone('linea-suave', '#2A2A38'),
  text: tone('tinta', '#FFFFFF'),
  textMuted: tone('tinta-3', '#9A9AB0'),
  link: tone('tinta', '#22D3EE'),              // an action written as text
  quiet: tone('tinta-3', '#22D3EE'),           // a mark beside a text
  accent: tone('acento', '#22D3EE'),           // the main action, what is chosen and what is running
  accentInk: tone('sobre-acento', '#04121A'),
  success: tone('bien', '#4ADE80'),
  danger: tone('peligro-tinta', '#F45B69'),
  dangerSoft: tone('peligro-velo', '#F45B6955'),
  purple: tone('tinta-2', '#8B5CF6'),          // finished
  live: tone('bien', '#4ADE80'),
};
export const radius = web ? { sm: 5, md: 5, lg: 7, pill: 5 } : { sm: 8, md: 12, lg: 16, pill: 999 };
export const space = (n: number) => n * 4;
/** Height of anything to press: compact with a mouse, a fingertip on a phone. */
export const tap = (web ? 'var(--g-toque,30px)' : 44) as number;
/** The size of a text of the native app, on the shorter scale of the family. */
export const size = (n: number) => (web ? (n <= 12 ? 12 : n <= 18 ? 13 : 19) : n);
export const medium = web ? ('500' as const) : ('700' as const);
export const bold = web ? ('600' as const) : ('800' as const);
export const linkWeight = web ? ('500' as const) : undefined;
export const upper = web ? {} : { textTransform: 'uppercase' as const };
export const wide = web ? {} : { letterSpacing: 1 };
export const font = {
  display: { fontSize: size(30), fontWeight: bold, color: colors.text },
  h1: { fontSize: web ? 15 : 22, fontWeight: bold, color: colors.text },
  h2: { fontSize: size(17), fontWeight: web ? ('600' as const) : ('700' as const), color: colors.text },
  body: { fontSize: size(15), color: colors.text },
  muted: { fontSize: web ? 12.5 : 13, color: colors.textMuted },
};
