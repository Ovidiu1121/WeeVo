import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { fonts } from './theme';

export function Text({ style, ...props }: TextProps) {
  const resolved = StyleSheet.flatten(style);
  const bold = resolved?.fontWeight === 'bold' || Number(resolved?.fontWeight) >= 600;
  const family = resolved?.fontFamily === fonts.heading ? fonts.heading : bold ? fonts.semibold : fonts.body;
  return <NativeText {...props} style={[style, {fontFamily: family, fontWeight: 'normal'}]} />;
}
