import { Link } from 'expo-router';
import { Button } from 'react-native';

import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import { supabase } from '../../lib/supabase';

export default function ProfileScreen() {
  return (
    <PlaceholderScreen title="Perfil">
      {/* TEMP: test link, remove when the real profile exists. */}
      <Link href="/connect-steam">Conectar a Steam</Link>
      {/* After signing out, the root layout sends the person to "Entrar". */}
      <Button title="Sair" onPress={() => supabase.auth.signOut({ scope: 'local' })} />
    </PlaceholderScreen>
  );
}
