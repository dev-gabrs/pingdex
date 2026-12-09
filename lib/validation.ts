// Sign-up rules, repeated in the app ONLY to give instant feedback under each
// field. The rules that count are the ones on the server (the database
// function public.signup_validation_error and the Supabase Auth password
// settings): anyone can skip the app and talk to the server directly.
// Keep these in sync with supabase/migrations/*_auth_signup_validation.sql.

// Number of digits in the e-mail code. Must match the project setting
// "Email OTP Length" (Authentication > Sign In / Providers > Email).
export const OTP_LENGTH = 8;

export const MIN_AGE = 14;

const USERNAME_FORMAT = /^[a-z0-9_][a-z0-9._]{2,19}$/;
// Same characters as the profiles_display_name_format check.
const DISPLAY_NAME_FORMAT = /^[A-Za-z0-9À-ÖØ-öø-ÿĀ-ſ ._]{1,30}$/;
// Symbols Supabase Auth counts as "symbols" in its password settings.
const PASSWORD_SYMBOL = /[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/;
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_RULE_TEXT =
  'A senha precisa ter pelo menos 8 caracteres, com pelo menos uma letra, um número e um símbolo (como ! @ # $ %).';

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

export function isUsernameFormatValid(username: string) {
  return USERNAME_FORMAT.test(username) && !username.includes('..');
}

export function validateEmail(email: string): string | null {
  if (!email.trim()) {
    return 'Digite seu e-mail.';
  }
  if (!EMAIL_FORMAT.test(email.trim())) {
    return 'E-mail inválido.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (
    password.length < 8 ||
    !/[A-Za-z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !PASSWORD_SYMBOL.test(password)
  ) {
    return PASSWORD_RULE_TEXT;
  }
  // Supabase Auth does not accept passwords longer than 72 characters.
  if (password.length > 72) {
    return 'A senha pode ter no máximo 72 caracteres.';
  }
  return null;
}

export function validateUsername(value: string): string | null {
  const username = normalizeUsername(value);
  if (!username) {
    return 'O nome de usuário é obrigatório.';
  }
  if (!isUsernameFormatValid(username)) {
    return 'Nome de usuário inválido. Use de 3 a 20 caracteres: letras, números, "." e "_". Não pode começar com "." nem ter ".." seguidos.';
  }
  return null;
}

// Optional: empty means "no display name".
export function validateDisplayName(value: string): string | null {
  const displayName = value.normalize('NFC').trim();
  if (!displayName) {
    return null;
  }
  if (!DISPLAY_NAME_FORMAT.test(displayName)) {
    return 'Nome de perfil inválido. Use até 30 caracteres: letras, números, espaço, "." e "_". Sem emoji.';
  }
  return null;
}

// Today's date (YYYY-MM-DD) in the Sao Paulo time zone, like the server.
function todayInSaoPaulo() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toIsoDate(year: number, month: number, day: number) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// Turns the typed digits into DD/MM/AAAA while the person types.
export function formatBirthDateInput(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

// Checks a DD/MM/AAAA date. Returns the error message, or the date in the
// format the server expects (YYYY-MM-DD).
export function parseBirthDate(value: string): { error: string } | { isoDate: string } {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!value.trim()) {
    return { error: 'A data de nascimento é obrigatória.' };
  }
  if (!match) {
    return { error: 'Data de nascimento inválida. Use o formato DD/MM/AAAA.' };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return { error: 'Data de nascimento inválida.' };
  }

  const birthDate = toIsoDate(year, month, day);
  const today = todayInSaoPaulo();
  if (birthDate > toIsoDate(today.year, today.month, today.day)) {
    return { error: 'A data de nascimento não pode estar no futuro.' };
  }
  if (birthDate < '1900-01-01') {
    return { error: 'Data de nascimento inválida.' };
  }

  // Latest birth date allowed: today minus 14 years (29/02 becomes 28/02).
  const limitYear = today.year - MIN_AGE;
  const limit = toIsoDate(
    limitYear,
    today.month,
    Math.min(today.day, daysInMonth(limitYear, today.month)),
  );
  if (birthDate > limit) {
    return { error: `É preciso ter pelo menos ${MIN_AGE} anos para criar uma conta.` };
  }

  return { isoDate: birthDate };
}

export function validateOtp(code: string): string | null {
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code)) {
    return `Digite o código de ${OTP_LENGTH} números que chegou no seu e-mail.`;
  }
  return null;
}
