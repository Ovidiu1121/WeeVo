import { router } from 'expo-router';
import { Text } from '../../Typography';
import { icons, PillButton, SectionCard, text } from '../../design';

/** This feature's section of the trip screen: a link to the partner offers page. */
export function OffersCard({ tripId }: { tripId: number }) {
  return (
    <SectionCard icon={icons.wallet} title="Book & save">
      <Text style={text.body}>Hotels, activities and travel insurance from our partners. Partner offers are marked.</Text>
      <PillButton title="View offers" variant="outline" onPress={() => router.push(`/trip/${tripId}/offers`)} />
    </SectionCard>
  );
}
