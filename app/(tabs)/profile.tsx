import { Link } from 'expo-router';

import { PlaceholderScreen } from '../../components/PlaceholderScreen';

export default function ProfileScreen() {
  return (
    <PlaceholderScreen title="Perfil">
      {/* TEMP: test link, remove when the real profile exists. */}
      <Link href="/connect-steam">Conectar a Steam</Link>
      {/* TEMP: test link, remove when login exists. */}
      <Link href="/login">Entrar</Link>
      {/* TEMP: test link, remove when sign-up exists. */}
      <Link href="/signup">Criar conta</Link>
    </PlaceholderScreen>
  );
}
