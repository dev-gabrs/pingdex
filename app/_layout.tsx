import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return (
    <>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="game/[id]/index" options={{ title: 'Página do jogo' }} />
        <Stack.Screen name="game/[id]/guide" options={{ title: 'Guia de platina' }} />
        <Stack.Screen name="connect-steam" options={{ title: 'Conectar a Steam' }} />
        <Stack.Screen name="(auth)/login" options={{ title: 'Entrar' }} />
        <Stack.Screen name="(auth)/signup" options={{ title: 'Criar conta' }} />
      </Stack>
      <StatusBar style="auto" />
    </>
  );
}
