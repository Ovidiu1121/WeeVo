import { router } from 'expo-router';
import { Text } from '../../Typography';
import { StyleSheet } from 'react-native';
import { colors } from '../../theme';
import { Button, Card, Muted } from '../../ui';

/** This feature's section of the trip screen: a link to the partner offers page. */
export function OffersCard({ tripId }: { tripId: number }) {
  return (
    <Card>
      <Text accessibilityRole="header" style={local.title}>Book & save</Text>
      <Muted>Hotels, activities and travel insurance from our partners. Partner offers are marked.</Muted>
      <Button title="View offers" onPress={() => router.push(`/trip/${tripId}/offers`)} />
    </Card>
  );
}

const local = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
});
