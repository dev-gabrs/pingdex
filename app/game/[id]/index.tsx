import { Link, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';

import { PlaceholderScreen } from '../../../components/PlaceholderScreen';

export default function GameScreen() {
  const { id } = useLocalSearchParams<'/game/[id]'>();

  return (
    <PlaceholderScreen title="Página do jogo">
      <Text>id: {id}</Text>
      {/* TEMP: test link, remove when the real game page exists. */}
      <Link href={{ pathname: '/game/[id]/guide', params: { id } }}>Abrir guia de platina</Link>
    </PlaceholderScreen>
  );
}
