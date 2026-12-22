// What the native build finds in place of the web pages: nothing, its own screens stay as they are.
import type React from 'react';
type Page = React.ComponentType<any>;
const none: Page = () => null;
export const Shell = none, Today = none, Library = none, GamePage = none, Wishes = none, Collections = none, Calendar = none, Stats = none, Journal = none;
