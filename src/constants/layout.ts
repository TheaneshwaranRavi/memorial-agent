import { Platform } from 'react-native';

export const TAB_BAR_HEIGHT = 64;
export const TAB_BAR_BOTTOM = Platform.OS === 'ios' ? 24 : 14;

// The tab bar floats over the screens, so keep content this far from the bottom.
export const TAB_BAR_SPACE = TAB_BAR_BOTTOM + TAB_BAR_HEIGHT + 12;
