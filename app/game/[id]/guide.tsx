import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';

import { PlaceholderScreen } from '../../../components/PlaceholderScreen';

export default function GuideScreen() {
  const { id } = useLocalSearchParams<'/game/[id]/guide'>();

  return (
    <PlaceholderScreen title="Guia de platina">
      <Text>id: {id}</Text>
    </PlaceholderScreen>
  );
}
