import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

type FormFieldProps = TextInputProps & {
  label: string;
  // Red message under the field (validation error).
  error?: string | null;
  // Grey message under the field (rule or status), shown when there is no error.
  hint?: string | null;
};

// Text field with a label and a message underneath. Minimal styling only:
// the final colors come later with the PingDex visual identity.
export function FormField({ label, error, hint, style, ...inputProps }: FormFieldProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, error ? styles.inputError : null, style]}
        accessibilityLabel={label}
        {...inputProps}
      />
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 4,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: '#999',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 16,
  },
  inputError: {
    borderColor: '#c00',
  },
  error: {
    color: '#c00',
    fontSize: 13,
  },
  hint: {
    color: '#555',
    fontSize: 13,
  },
});
