import type { AuthError } from '@supabase/supabase-js';

import { PASSWORD_RULE_TEXT } from './validation';

// Turns Supabase Auth errors into Portuguese messages for the screens.
// Never say whether an e-mail already has an account.

const GENERIC_SIGNUP_ERROR = 'Não foi possível criar a conta. Confira os dados e tente de novo.';
const GENERIC_ERROR = 'Algo deu errado. Confira sua internet e tente de novo.';
const TOO_MANY_ATTEMPTS = 'Muitas tentativas seguidas. Espere um pouco e tente de novo.';

function isRateLimit(error: AuthError) {
  return (
    error.status === 429 ||
    error.code === 'over_request_rate_limit' ||
    error.code === 'over_email_send_rate_limit'
  );
}

// The "Before User Created" hook (database function
// public.before_user_created_hook) refuses a sign-up with HTTP 400 and its
// own Portuguese message and the code "unknown" (tested on 2026-12-09).
function isHookMessage(error: AuthError) {
  return error.status === 400 && (!error.code || error.code === 'unknown');
}

export function signUpErrorMessage(error: AuthError) {
  if (error.code === 'weak_password') {
    return PASSWORD_RULE_TEXT;
  }
  if (isRateLimit(error)) {
    return TOO_MANY_ATTEMPTS;
  }
  if (isHookMessage(error)) {
    return error.message;
  }
  return GENERIC_SIGNUP_ERROR;
}

export function signInErrorMessage(error: AuthError) {
  if (error.code === 'invalid_credentials') {
    return 'E-mail ou senha incorretos.';
  }
  if (error.code === 'email_not_confirmed') {
    return 'Seu e-mail ainda não foi confirmado. Digite o código que enviamos para ele.';
  }
  if (isRateLimit(error)) {
    return TOO_MANY_ATTEMPTS;
  }
  return GENERIC_ERROR;
}

export function verifyErrorMessage(error: AuthError) {
  if (isRateLimit(error)) {
    return TOO_MANY_ATTEMPTS;
  }
  if (error.code === 'otp_expired' || error.status === 403) {
    return 'Código errado ou vencido. Confira os números ou peça um novo código.';
  }
  return GENERIC_ERROR;
}

export function resendErrorMessage(error: AuthError) {
  if (isRateLimit(error)) {
    return 'Espere um pouco antes de pedir outro código.';
  }
  return GENERIC_ERROR;
}
