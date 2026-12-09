import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Button, ScrollView, StyleSheet, Text } from 'react-native';

import { FormField } from '../../components/FormField';
import { resendErrorMessage, verifyErrorMessage } from '../../lib/auth-errors';
import { supabase } from '../../lib/supabase';
import { OTP_LENGTH, validateOtp } from '../../lib/validation';

// Supabase sends at most one e-mail per person every 60 seconds.
const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyScreen() {
  // fromSignup: a code was just sent, so the resend button starts waiting.
  const { email = '', fromSignup } = useLocalSearchParams<{ email?: string; fromSignup?: string }>();
  const [code, setCode] = useState('');
  const [triedSubmit, setTriedSubmit] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState(
    fromSignup
      ? 'Se o e-mail ainda não tiver conta, enviamos um código.'
      : 'Digite o código que enviamos para o seu e-mail. Se ele não chegou ou venceu, peça outro.',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(fromSignup ? RESEND_COOLDOWN_SECONDS : 0);

  // Counts the resend wait down, one second at a time.
  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const codeError = triedSubmit ? validateOtp(code) : null;

  async function handleVerify() {
    setTriedSubmit(true);
    setFormError(null);
    if (validateOtp(code)) {
      return;
    }

    setIsSubmitting(true);
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'signup' });
    setIsSubmitting(false);

    // On success the session changes and the root layout opens the tabs.
    if (error) {
      setFormError(verifyErrorMessage(error));
    }
  }

  async function handleResend() {
    setFormError(null);
    setCooldown(RESEND_COOLDOWN_SECONDS);
    const { error } = await supabase.auth.resend({ type: 'signup', email });
    if (error) {
      setFormError(resendErrorMessage(error));
      return;
    }
    setNotice('Se o e-mail tiver uma conta esperando confirmação, enviamos um novo código.');
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text>{notice}</Text>
      <Text style={styles.email}>{email}</Text>

      <FormField
        label="Código"
        value={code}
        onChangeText={(value) => setCode(value.replace(/\D/g, ''))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        maxLength={OTP_LENGTH}
        placeholder={'0'.repeat(OTP_LENGTH)}
        error={codeError}
      />

      {formError ? <Text style={styles.formError}>{formError}</Text> : null}

      {isSubmitting ? <ActivityIndicator /> : <Button title="Confirmar" onPress={handleVerify} />}

      <Button
        title={cooldown > 0 ? `Reenviar código (${cooldown}s)` : 'Reenviar código'}
        onPress={handleResend}
        disabled={cooldown > 0 || !email}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    gap: 16,
  },
  email: {
    fontWeight: '600',
  },
  formError: {
    color: '#c00',
  },
});
