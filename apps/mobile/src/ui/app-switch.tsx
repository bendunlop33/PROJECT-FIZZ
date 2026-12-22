import { Switch, type SwitchProps } from 'react-native';

import { useTheme } from '../theme';

/** The system switch in the app's colours (build-22dec S5). `accessibilityLabel` is required: a bare switch says nothing. */
export function AppSwitch(props: SwitchProps & { accessibilityLabel: string }) {
  const theme = useTheme();
  const off = theme.colors['bg.raised'];
  return <Switch trackColor={{ true: theme.colors.accent, false: off }} ios_backgroundColor={off} thumbColor={props.value === true ? theme.colors['on.accent'] : theme.colors['text.primary']} hitSlop={8} {...props} />;
}
