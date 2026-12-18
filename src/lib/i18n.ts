export type ServerLocale = 'pt-BR' | 'en';

const messages = {
  en: {
    'server.internalError': 'Internal server error',
    'server.contentTypeJson': 'Content-Type must be application/json',
    'server.originNotAllowed': 'Origin not allowed',
    'server.routeNotFound': 'Route not found',
    'server.payloadTooLarge': 'Passkey response is too large.',
    'validation.invalidData': 'Invalid data',
    'http.tooManyAttempts': 'Too many attempts. Please wait a moment.',
    'session.required': 'Not authenticated',
    'session.recoveryRestricted':
      'Register a new passkey to finish recovering your account',
    'auth.challengeMissing': 'Missing challenge. Please try again.',
    'auth.challengeExpiredOrUsed':
      'Challenge expired or already used. Please try again.',
    'auth.challengeInvalid': 'Invalid challenge.',
    'auth.registrationClosed':
      'Public registration is closed. Log in to add a device.',
    'auth.sessionRequiredToAddPasskey':
      'A session is required to add a passkey.',
    'auth.verificationFailed': 'Passkey verification failed.',
    'auth.credentialAlreadyRegistered':
      'This passkey is already registered. Use another device or key.',
    'auth.credentialNotRegistered': 'Passkey not registered on this account.',
    'auth.credentialBelongsToAnotherAccount': 'Passkey belongs to another account.',
    'auth.signatureInvalid': 'Invalid passkey signature.',
    'recovery.invalidOrUsed': 'Invalid or already used code.',
    'credentials.notFound': 'Passkey not found.',
    'credentials.lastPasskeyNeedsCodes':
      'This is your last passkey. Generate backup codes before removing it.',
    'enrollment.invalidOrExpired': 'Invalid or expired device code.',
    'sessions.notFound': 'Session not found.',
    'subjects.notFound': 'Subject not found.',
    'reviews.notFound': 'Review not found.',
    'reviews.alreadyScheduled': 'This session already has a scheduled review.',
  },
  'pt-BR': {
    'server.internalError': 'Erro interno do servidor',
    'server.contentTypeJson': 'Content-Type deve ser application/json',
    'server.originNotAllowed': 'Origem não permitida',
    'server.routeNotFound': 'Rota não encontrada',
    'server.payloadTooLarge': 'Resposta da passkey muito grande.',
    'validation.invalidData': 'Dados inválidos',
    'http.tooManyAttempts': 'Muitas tentativas. Aguarde um pouco.',
    'session.required': 'Não autenticado',
    'session.recoveryRestricted':
      'Registre uma nova passkey para concluir a recuperação da conta',
    'auth.challengeMissing': 'Challenge ausente. Tente novamente.',
    'auth.challengeExpiredOrUsed':
      'Challenge expirado ou já utilizado. Tente novamente.',
    'auth.challengeInvalid': 'Challenge inválido.',
    'auth.registrationClosed':
      'Cadastro público fechado. Faça login para adicionar um dispositivo.',
    'auth.sessionRequiredToAddPasskey':
      'Sessão necessária para adicionar uma passkey.',
    'auth.verificationFailed': 'Verificação da passkey falhou.',
    'auth.credentialAlreadyRegistered':
      'Esta passkey já está registrada. Use outro dispositivo ou chave.',
    'auth.credentialNotRegistered':
      'Passkey não registrada nesta conta.',
    'auth.credentialBelongsToAnotherAccount': 'Passkey de outra conta.',
    'auth.signatureInvalid': 'Assinatura da passkey inválida.',
    'recovery.invalidOrUsed': 'Código inválido ou já utilizado.',
    'credentials.notFound': 'Passkey não encontrada.',
    'credentials.lastPasskeyNeedsCodes':
      'Esta é sua última passkey. Gere códigos de backup antes de removê-la.',
    'enrollment.invalidOrExpired': 'Código de dispositivo inválido ou expirado.',
    'sessions.notFound': 'Sessão não encontrada.',
    'subjects.notFound': 'Matéria não encontrada.',
    'reviews.notFound': 'Revisão não encontrada.',
    'reviews.alreadyScheduled': 'Esta sessão já tem uma revisão agendada.',
  },
} as const;

export type MessageKey = keyof (typeof messages)['en'];

interface RequestLike {
  req: { header: (name: string) => string | undefined };
}

/** Content negotiation via Accept-Language; English is the canonical fallback. */
export function localeFromRequest(c: RequestLike): ServerLocale {
  const acceptLanguage = c.req.header('Accept-Language')?.toLowerCase() ?? '';
  return acceptLanguage.startsWith('pt') ? 'pt-BR' : 'en';
}

export function errorMessage(c: RequestLike, key: MessageKey): string {
  return messages[localeFromRequest(c)][key];
}

/** Fallback display name shown in the authenticator picker when none is given. */
export function defaultDisplayName(c: RequestLike): string {
  return localeFromRequest(c) === 'pt-BR' ? 'Usuário' : 'User';
}
