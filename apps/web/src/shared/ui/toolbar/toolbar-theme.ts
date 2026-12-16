import { createContext } from 'react';
import type { ThemeConfig } from 'antd';
import { COLOR_PRIMARY } from '../theme-tokens.ts';

/** Высота всех элементов тулбара — 36px, как в CRM и sarbon-frontend (PAGE_TOOLBAR_CONTROL_HEIGHT_PX). */
export const TOOLBAR_CONTROL_HEIGHT = 36;

/**
 * Что значит «large» внутри тулбара (sarbon: PAGE_TOOLBAR_THEME): 36px, поля и фильтры — пилюли,
 * кнопки скруглены на 12px. Пара с `componentSize="large"`; формы и окна вне тулбара не затрагивает.
 */
export const TOOLBAR_THEME: ThemeConfig = {
  token: { controlHeightLG: TOOLBAR_CONTROL_HEIGHT, fontSizeLG: 14 },
  components: {
    Input: { borderRadiusLG: TOOLBAR_CONTROL_HEIGHT / 2 },
    Select: { borderRadiusLG: TOOLBAR_CONTROL_HEIGHT / 2 },
    DatePicker: { borderRadiusLG: TOOLBAR_CONTROL_HEIGHT / 2 },
    Button: { borderRadiusLG: 12 },
    Segmented: {
      controlHeight: TOOLBAR_CONTROL_HEIGHT,
      controlHeightLG: TOOLBAR_CONTROL_HEIGHT,
      borderRadiusLG: 12,
      borderRadiusSM: 9,
      // Дорожка и поднятая пилюля выбранного пункта — как у вкладок sarbon (SEGMENTED_LIGHT).
      trackBg: '#e9edfb',
      itemColor: '#475569',
      itemHoverColor: '#0f172a',
      itemSelectedBg: '#ffffff',
      itemSelectedColor: COLOR_PRIMARY,
    },
  },
};

/**
 * Строка под тулбаром, куда `FilterBar` переносит пилюли выбранных фильтров: рядом с поиском и
 * инструментами им на 1280px места нет (sarbon: ToolbarPillsSlotContext).
 */
export const PillsSlotContext = createContext<HTMLDivElement | null>(null);
