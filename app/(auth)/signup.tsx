import { Link, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Button, ScrollView, StyleSheet, Text } from 'react-native';

import { FormField } from '../../components/FormField';
import { signUpErrorMessage } from '../../lib/auth-errors';
import { supabase } from '../../lib/supabase';
import {
  PASSWORD_RULE_TEXT,
  formatBirthDateInput,
  isUsernameFormatValid,
  normalizeUsername,
  parseBirthDate,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
} from '../../lib/validation';

type Fields = {
  email: string;
  password: string;
  username: string;
  displayName: string;
  birthDate: string;
};

type FieldErrors = Partial<Record<keyof Fields, string>>;

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken';

// Wait this long after the last key before asking the server about the username.
const USERNAME_CHECK_DELAY_MS = 500;

function validateFields(fields: Fields): FieldErrors {
  const birthDate = parseBirthDate(fields.birthDate);
  const errors: FieldErrors = {
    email: validateEmail(fields.email) ?? undefined,
    password: validatePassword(fields.password) ?? undefined,
    username: validateUsername(fields.username) ?? undefined,
    displayName: validateDisplayName(fields.displayName) ?? undefined,
    birthDate: 'error' in birthDate ? birthDate.error : undefined,
  };
  return Object.fromEntries(
    Object.entries(errors).filter(([, message]) => message),
  ) as FieldErrors;
}

export default function SignupScreen() {
  const router = useRouter();
  const [fields, setFields] = useState<Fields>({
    email: '',
    password: '',
    username: '',
    displayName: '',
    birthDate: '',
  });
  // Errors appear after the first try to submit, then follow the typing.
  const [triedSubmit, setTriedSubmit] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>('idle');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fieldErrors = triedSubmit ? validateFields(fields) : {};

  function updateField(name: keyof Fields, value: string) {
    setFields((current) => ({ ...current, [name]: value }));
  }

  // Username hint: asks the server only after the person stops typing
  // (debounce), and only when the format is already valid.
  useEffect(() => {
    const username = normalizeUsername(fields.username);
    if (!isUsernameFormatValid(username)) {
      setUsernameStatus('idle');
      return;
    }

    setUsernameStatus('checking');
    let isCurrent = true;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc('is_username_available', { username });
      if (!isCurrent) {
        return; // the person typed something else meanwhile
      }
      setUsernameStatus(error ? 'idle' : data ? 'available' : 'taken');
    }, USERNAME_CHECK_DELAY_MS);

    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [fields.username]);

  const usernameHint =
    usernameStatus === 'checking'
      ? 'Verificando…'
      : usernameStatus === 'available'
        ? 'Disponível ✓'
        : 'De 3 a 20 caracteres: letras, números, "." e "_".';
  const usernameError =
    fieldErrors.username ??
    (usernameStatus === 'taken' ? 'Esse nome de usuário já está em uso.' : null);

  async function handleSubmit() {
    setTriedSubmit(true);
    setFormError(null);

    const errors = validateFields(fields);
    const birthDate = parseBirthDate(fields.birthDate);
    if (Object.keys(errors).length > 0 || usernameStatus === 'taken' || 'error' in birthDate) {
      return;
    }

    const email = fields.email.trim();
    const displayName = fields.displayName.normalize('NFC').trim();

    setIsSubmitting(true);
    const { error } = await supabase.auth.signUp({
      email,
      password: fields.password,
      options: {
        data: {
          username: normalizeUsername(fields.username),
          birth_date: birthDate.isoDate,
          ...(displayName ? { display_name: displayName } : {}),
        },
      },
    });
    setIsSubmitting(false);

    if (error) {
      setFormError(signUpErrorMessage(error));
      return;
    }

    // Same path whether or not the e-mail already had an account, so the
    // screen never reveals who is registered.
    router.push({ pathname: '/verify', params: { email, fromSignup: '1' } });
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <FormField
        label="E-mail"
        value={fields.email}
        onChangeText={(value) => updateField('email', value)}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        error={fieldErrors.email}
      />
      <FormField
        label="Senha"
        value={fields.password}
        onChangeText={(value) => updateField('password', value)}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        error={fieldErrors.password}
        hint={PASSWORD_RULE_TEXT}
      />
      <FormField
        label="Nome de usuário"
        value={fields.username}
        onChangeText={(value) => updateField('username', value)}
        autoCapitalize="none"
        autoCorrect={false}
        error={usernameError}
        hint={usernameHint}
      />
      <FormField
        label="Nome de perfil (opcional)"
        value={fields.displayName}
        onChangeText={(value) => updateField('displayName', value)}
        error={fieldErrors.displayName}
        hint="Até 30 caracteres. Se ficar vazio, aparece o nome de usuário."
      />
      <FormField
        label="Data de nascimento"
        value={fields.birthDate}
        onChangeText={(value) => updateField('birthDate', formatBirthDateInput(value))}
        placeholder="DD/MM/AAAA"
        keyboardType="number-pad"
        maxLength={10}
        error={fieldErrors.birthDate}
      />

      {formError ? <Text style={styles.formError}>{formError}</Text> : null}

      {isSubmitting ? (
        <ActivityIndicator />
      ) : (
        <Button title="Criar conta" onPress={handleSubmit} />
      )}

      <Link href="/login" replace style={styles.link}>
        Já tenho conta: entrar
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
