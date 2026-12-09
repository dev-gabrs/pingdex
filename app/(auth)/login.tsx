import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Button, ScrollView, StyleSheet, Text } from 'react-native';

import { FormField } from '../../components/FormField';
import { signInErrorMessage } from '../../lib/auth-errors';
import { supabase } from '../../lib/supabase';
import { validateEmail } from '../../lib/validation';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [triedSubmit, setTriedSubmit] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailError = triedSubmit ? validateEmail(email) : null;
  const passwordError = triedSubmit && !password ? 'Digite sua senha.' : null;

  async function handleSubmit() {
    setTriedSubmit(true);
    setFormError(null);
    setNeedsConfirmation(false);
    if (validateEmail(email) || !password) {
      return;
    }

    setIsSubmitting(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setIsSubmitting(false);

    // On success there is nothing to do here: the session changes and the
    // root layout opens the tabs.
    if (error) {
      setFormError(signInErrorMessage(error));
      setNeedsConfirmation(error.code === 'email_not_confirmed');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <FormField
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        error={emailError}
      />
      <FormField
        label="Senha"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        error={passwordError}
      />

      {formError ? <Text style={styles.formError}>{formError}</Text> : null}
      {needsConfirmation ? (
        <Button
          title="Digitar o código de confirmação"
          onPress={() => router.push({ pathname: '/verify', params: { email: email.trim() } })}
        />
      ) : null}

      {isSubmitting ? <ActivityIndicator /> : <Button title="Entrar" onPress={handleSubmit} />}

      <Link href="/signup" replace style={styles.link}>
        Não tenho conta: criar conta
      </Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    gap: 16,
  },
  formError: {
    color: '#c00',
  },
  link: {
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
});
