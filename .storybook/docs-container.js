import { DocsContainer } from '@storybook/addon-docs/blocks';
import { createElement, useEffect, useLayoutEffect, useState } from 'react';
import { GLOBALS_UPDATED } from 'storybook/internal/core-events';
import { create } from 'storybook/theming';
import { setLyraStyle } from '../packages/lyra-ui/src/theme/theme.js';

import {
  normalizeStoryPresentation,
  normalizeStoryThemeName,
  storyColor,
  storyGlobalsFromUrl,
  storyToken,
} from './theme-contract.js';

function productionDocsTheme(themeName) {
  return create({
    base: normalizeStoryThemeName(themeName),
    colorPrimary: storyColor('brand'),
    colorSecondary: storyColor('brand'),
    appBg: storyColor('surface'),
    appContentBg: storyColor('surface'),
    appPreviewBg: storyColor('surface'),
    appBorderColor: storyColor('border'),
    appHoverBg: storyColor('brandQuiet'),
    textColor: storyColor('text'),
    textMutedColor: storyColor('quiet'),
    barBg: storyColor('surface'),
    barTextColor: storyColor('quiet'),
    barSelectedColor: storyColor('brand'),
    barHoverColor: storyColor('text'),
    inputBg: storyColor('surface'),
    inputBorder: storyColor('border'),
    inputTextColor: storyColor('text'),
    fontBase: storyToken('--lr-theme-font-family-body'),
    fontCode: storyToken('--lr-theme-font-family-mono'),
  });
}

function themeFromUrl() {
  try {
    return storyGlobalsFromUrl(window.parent.location.href).theme;
  } catch {
    return undefined;
  }
}

function initialThemeName(context) {
  try {
    const story = context.componentStories()[0];
    if (story) return normalizeStoryThemeName(context.getStoryContext(story).globals.theme);
  } catch {
    // An unattached MDX page has no component story; use its URL/document state below.
  }

  return normalizeStoryThemeName(
    document.documentElement.dataset.lrMode ?? themeFromUrl(),
  );
}

export function LyraDocsContainer({ context, children }) {
  // Only the mode needs an initial value: the preview has already applied the other choices. A
  // guide page has no story decorator to re-run, so later changes of every choice land here.
  const [presentation, setPresentation] = useState(() => ({ theme: initialThemeName(context) }));
  const { theme: themeName, look, surface, accent, direction } = presentation;
  const [docsTheme, setDocsTheme] = useState(() => productionDocsTheme(themeName));

  useLayoutEffect(() => {
    setLyraStyle({ mode: themeName });
    setLyraStyle({ look, surface, accent });
    if (direction) {
      document.documentElement.dir = direction;
      document.documentElement.dataset.lyraDirection = direction;
    }
    setDocsTheme(productionDocsTheme(themeName));
  }, [themeName, look, surface, accent, direction]);

  useEffect(() => {
    const onGlobalsUpdated = ({ globals }) => {
      setPresentation(normalizeStoryPresentation(globals));
    };
    context.channel.on(GLOBALS_UPDATED, onGlobalsUpdated);
    return () => context.channel.off(GLOBALS_UPDATED, onGlobalsUpdated);
  }, [context.channel]);

  return createElement(
    DocsContainer,
    { context, theme: docsTheme },
    children,
  );
}
