export type Locale = 'pt-BR' | 'en';
export type LocalePreference = 'system' | Locale;

export interface Translations {
  brandTagline: string;
  loading: string;
  logout: string;
  hello: (name: string) => string;
  fallbackUserName: string;
  tabsLabel: string;
  newSessionSr: string;
  durationLabel: string;
  cancelledError: string;
  passkeyExistsError: string;
  secureContextError: string;
  abortedError: string;
  offlineError: string;
  genericError: string;
  savedNotice: string;
  endedNotice: string;
  confirmEndEarly: string;
  confirmRemovePasskey: (name: string) => string;
  confirmRegenerateCodes: string;
  copyFailed: string;
  loginTitle: string;
  savedPasskeySr: string;
  autofillPlaceholder: string;
  loginButton: string;
  waitingPasskey: string;
  recoveryDetailsSummary: string;
  recoveryCodePlaceholder: string;
  pairingCodePlaceholder: string;
  recoverySubmit: string;
  unsupportedTitle: string;
  unsupportedBody: string;
  createAccountTitle: string;
  yourNameLabel: string;
  yourNamePlaceholder: string;
  createPasskeyButton: string;
  createAccountHint: string;
  codesTitle: string;
  codesBody: string;
  copyCodes: string;
  copied: string;
  alreadySaved: string;
  temporaryAccessTitle: string;
  temporaryAccessBody: string;
  registerNewPasskey: string;
  addDeviceTitle: string;
  addDeviceBody: string;
  generateDeviceCode: string;
  deviceCodeExpires: (date: string) => string;
  closeButton: string;
  pairingDetailsSummary: string;
  pairingSubmit: string;
  tabFocus: string;
  tabHistory: string;
  tabSettings: string;
  tabAccount: string;
  themeLight: string;
  themeDark: string;
  themeSystem: string;
  languageTitle: string;
  languageSystem: string;
  languagePortuguese: string;
  languageEnglish: string;
  pause: string;
  resume: string;
  pausedWord: string;
  distractionButton: string;
  endButton: string;
  intentionFallback: string;
  elapsedOf: (elapsed: string, total: string) => string;
  distractions: (count: number) => string;
  intentionLabel: string;
  intentionPlaceholder: string;
  soundLabel: string;
  cleanScreenLabel: string;
  keepScreenAwake: string;
  subjectLabel: string;
  subjectNone: string;
  subjectAll: string;
  newSubject: string;
  newSubjectPlaceholder: string;
  createSubject: string;
  weekBySubject: string;
  noSessionsForSubject: string;
  reviewsDueTitle: string;
  scheduleReview: string;
  reviewScheduled: string;
  reviewAgain: string;
  reviewHard: string;
  reviewGood: string;
  reviewEasy: string;
  startReview: string;
  ambienceLabel: string;
  ambienceOff: string;
  ambienceRain: string;
  ambienceOcean: string;
  ambienceBrown: string;
  ambienceVolume: string;
  breaksEnabled: string;
  breaksForFocus: (focus: string, breakDuration: string) => string;
  breakPhaseLabel: string;
  skipBreak: string;
  breakDoneNotice: string;
  breakSkippedNotice: string;
  startFocus: (minutes: number) => string;
  customDurationSr: string;
  customDurationPlaceholder: string;
  formatDuration: (totalSeconds: number) => string;
  todayTitle: string;
  todaySummary: (total: number, completed: number) => string;
  syncing: string;
  syncPending: (count: number) => string;
  syncAllSynced: string;
  syncRetry: string;
  syncOffline: string;
  syncError: string;
  syncLastAttempt: (when: string) => string;
  offlineModeTitle: string;
  offlineModeBody: string;
  offlineAction: string;
  customDurationInvalid: string;
  startFocusInvalid: string;
  historyTitle: string;
  historyToday: (duration: string, count: number) => string;
  weeklySummary: (total: string, completed: number, average: string) => string;
  paginationPrevious: string;
  paginationNext: string;
  paginationPage: (current: number, total: number) => string;
  consistencyTitle: string;
  currentStreak: (days: number) => string;
  longestStreak: (days: number) => string;
  dailyGoalLabel: string;
  dailyGoalProgress: (done: string, goal: string) => string;
  dailyGoalMet: string;
  heatmapLess: string;
  heatmapMore: string;
  monthSummary: (activeDays: number, monthLabel: string) => string;
  historyEmpty: string;
  completedWord: string;
  partialWord: string;
  syncedBadge: string;
  pendingBadge: string;
  accountTitle: string;
  accountIntro: (name: string) => string;
  addPasskeyButton: string;
  addPasskeyHint: string;
  credentialsTitle: string;
  sessionsTitle: string;
  sessionsBody: string;
  noSessions: string;
  currentDevice: string;
  unknownDevice: string;
  revokeSession: string;
  revokeOthers: string;
  confirmRevokeSession: (label: string) => string;
  confirmRevokeOthers: string;
  authMethodLogin: string;
  authMethodRecovery: string;
  authMethodEnroll: string;
  noCredentials: string;
  deviceNameLabel: string;
  credentialMulti: string;
  credentialSingle: string;
  credentialGeneric: string;
  backupActiveSuffix: string;
  createdAt: (date: string) => string;
  lastUsed: (date: string) => string;
  renameButton: string;
  removeButton: string;
  saveButton: string;
  cancelButton: string;
  backupCodesTitle: string;
  backupCodesBody: string;
  regenerateCodesButton: string;
  appearanceTitle: string;
  preferencesTitle: string;
  preferencesBody: string;
  sessionPreferencesTitle: string;
  syncStatus: string;
  neverSynced: string;
}

const en: Translations = {
  brandTagline: 'One session at a time. No password, no email.',
  loading: 'Loading…',
  logout: 'Log out',
  hello: (name) => `Hello, ${name}`,
  fallbackUserName: 'You',
  tabsLabel: 'Sections',
  newSessionSr: 'New focus session',
  durationLabel: 'Duration',
  cancelledError: 'Operation cancelled or expired. Please try again.',
  passkeyExistsError:
    'This passkey already exists on this device. Use Sign in to continue.',
  secureContextError:
    'Passkeys require a secure context (HTTPS or localhost) in this browser.',
  abortedError: 'Operation cancelled.',
  offlineError: 'No connection to the server. Try again when you are back online.',
  genericError: 'Something went wrong. Please try again.',
  savedNotice: 'Session completed. Well done.',
  endedNotice: 'Session ended and recorded.',
  confirmEndEarly: 'End the session now? It just started.',
  confirmRemovePasskey: (name) => `Remove the passkey "${name}"?`,
  confirmRegenerateCodes:
    'Generate new codes? Current unused codes will be invalidated.',
  copyFailed: 'Could not copy automatically. Select the codes manually.',
  loginTitle: 'Sign in with a passkey',
  savedPasskeySr: 'Saved passkey',
  autofillPlaceholder: 'Tap to use your saved passkey',
  loginButton: 'Sign in with passkey',
  waitingPasskey: 'Waiting for your passkey…',
  recoveryDetailsSummary: 'Lost my devices — use a backup code',
  recoveryCodePlaceholder: 'XXXX-XXXX-XXXX-XXXX',
  pairingCodePlaceholder: 'XXXX-XXXX-XXXX',
  recoverySubmit: 'Recover',
  unsupportedTitle: 'Passkeys are not supported in this browser',
  unsupportedBody:
    'Use an up-to-date browser (Chrome, Edge, Firefox or Safari) over HTTPS or localhost. On mobile, recent Safari works with the deployed origin.',
  createAccountTitle: 'Create your account',
  yourNameLabel: 'What should we call you?',
  yourNamePlaceholder: 'Your name',
  createPasskeyButton: 'Create with passkey',
  createAccountHint:
    'After registering, additional devices are added while logged in, in account settings.',
  codesTitle: 'Keep your backup codes safe',
  codesBody:
    'Without email, these codes are the only way to recover your account if you lose every device. Take a photo or store them somewhere safe — they are only shown now.',
  copyCodes: 'Copy codes',
  copied: 'Copied!',
  alreadySaved: 'I saved them',
  temporaryAccessTitle: 'Temporary access',
  temporaryAccessBody:
    'Register a passkey on this device to continue. This works for account recovery and for pairing a new device.',
  registerNewPasskey: 'Register a new passkey',
  addDeviceTitle: 'Add another device',
  addDeviceBody:
    'Generate a one-time code and enter it on the new device to register its passkey on your account. The code expires in 10 minutes.',
  generateDeviceCode: 'Generate code',
  deviceCodeExpires: (date) => `Expires at ${date}`,
  closeButton: 'Close',
  pairingDetailsSummary: 'Add a new device — enter a pairing code',
  pairingSubmit: 'Continue',
  tabFocus: 'Focus',
  tabHistory: 'History',
  tabSettings: 'Settings',
  tabAccount: 'Account',
  themeLight: 'Light',
  themeDark: 'Dark',
  themeSystem: 'System',
  languageTitle: 'Language',
  languageSystem: 'System',
  languagePortuguese: 'Portuguese (Brazil)',
  languageEnglish: 'English',
  pause: 'Pause',
  resume: 'Resume',
  pausedWord: 'paused',
  distractionButton: 'Distraction +1',
  endButton: 'End',
  intentionFallback: 'Focus session',
  elapsedOf: (elapsed, total) => `${elapsed} of ${total}`,
  distractions: (count) =>
    count === 1 ? '1 distraction' : `${count} distractions`,
  intentionLabel: 'What will you get done? (optional)',
  intentionPlaceholder: 'E.g.: finish section 3 of the report',
  soundLabel: 'Sound when done',
  cleanScreenLabel: 'Clean screen (fullscreen)',
  keepScreenAwake: 'Keep screen awake',
  subjectLabel: 'Subject',
  subjectNone: 'No subject',
  subjectAll: 'All',
  newSubject: 'New subject',
  newSubjectPlaceholder: 'Subject name',
  createSubject: 'Create',
  weekBySubject: 'This week by subject',
  noSessionsForSubject: 'No sessions for this subject yet.',
  reviewsDueTitle: 'Due for review',
  scheduleReview: 'Schedule review',
  reviewScheduled: 'Review scheduled',
  reviewAgain: 'Again',
  reviewHard: 'Hard',
  reviewGood: 'Good',
  reviewEasy: 'Easy',
  startReview: 'Start review session',
  ambienceLabel: 'Focus sound',
  ambienceOff: 'Off',
  ambienceRain: 'Rain',
  ambienceOcean: 'Ocean',
  ambienceBrown: 'Brown noise',
  ambienceVolume: 'Volume',
  breaksEnabled: 'Automatic breaks',
  breaksForFocus: (focus, breakDuration) =>
    `Break of ${breakDuration} for a ${focus} focus`,
  breakPhaseLabel: 'Break',
  skipBreak: 'Skip break',
  breakDoneNotice: 'Break done. Ready for the next session?',
  breakSkippedNotice: 'Break skipped.',
  startFocus: (minutes) => `Start focus · ${minutes} min`,
  customDurationSr: 'Custom duration in minutes',
  customDurationPlaceholder: 'Custom',
  formatDuration: (totalSeconds) => {
    const min = Math.round(totalSeconds / 60);
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const rest = min % 60;
    return rest === 0 ? `${h}h` : `${h}h ${rest}min`;
  },
  todayTitle: 'Today',
  todaySummary: (total, completed) =>
    `${total} ${total === 1 ? 'session' : 'sessions'} · ${completed} completed`,
  syncing: 'Syncing…',
  syncPending: (count) =>
    count === 1
      ? '1 session waiting to sync'
      : `${count} sessions waiting to sync`,
  syncAllSynced: 'Everything is synced across your devices',
  syncRetry: 'Try syncing',
  syncOffline: 'Offline. Changes stay on this device.',
  syncError: 'Sync failed. Your sessions are still saved here.',
  syncLastAttempt: (when) => `Last attempt ${when}`,
  offlineModeTitle: 'Offline mode',
  offlineModeBody:
    'You are offline. The timer and history keep working with data saved on this device; account, subjects and reviews are unavailable until you reconnect.',
  offlineAction: 'Unavailable while offline',
  customDurationInvalid: 'Enter a whole number of minutes between 1 and 1440.',
  startFocusInvalid: 'Fix the duration to start',
  historyTitle: 'History',
  historyToday: (duration, count) =>
    `Today: ${duration} across ${count} ${count === 1 ? 'session' : 'sessions'}`,
  weeklySummary: (total, completed, average) =>
    `${total} this week · ${completed} completed · ${average}/day on average`,
  paginationPrevious: 'Previous',
  paginationNext: 'Next',
  paginationPage: (current, total) => `Page ${current} of ${total}`,
  consistencyTitle: 'Consistency',
  currentStreak: (days) =>
    `Current streak: ${days} ${days === 1 ? 'day' : 'days'}`,
  longestStreak: (days) =>
    `Longest streak: ${days} ${days === 1 ? 'day' : 'days'}`,
  dailyGoalLabel: 'Daily goal',
  dailyGoalProgress: (done, goal) => `${done} of ${goal} goal`,
  dailyGoalMet: 'Daily goal reached',
  heatmapLess: 'Less',
  heatmapMore: 'More',
  monthSummary: (activeDays, monthLabel) =>
    `${activeDays} active ${activeDays === 1 ? 'day' : 'days'} in ${monthLabel}`,
  historyEmpty: 'No sessions yet. Your first session will appear here.',
  completedWord: 'completed',
  partialWord: 'partial',
  syncedBadge: 'Synced',
  pendingBadge: 'Waiting to sync',
  accountTitle: 'Your account',
  accountIntro: (name) =>
    `${name} · no password and no email — your passkeys are your identity.`,
  addPasskeyButton: 'Add a passkey on this device',
  addPasskeyHint:
    "Register this device's biometrics or security key on your account.",
  credentialsTitle: 'Registered passkeys',
  sessionsTitle: 'Signed-in devices',
  sessionsBody:
    'Devices with an active session on your account. Revoke any device you no longer recognize.',
  noSessions: 'No active sessions found.',
  currentDevice: 'This device',
  unknownDevice: 'Unknown device',
  revokeSession: 'Revoke',
  revokeOthers: 'Revoke other sessions',
  confirmRevokeSession: (label) => `Revoke the session on ${label}? That device will be signed out.`,
  confirmRevokeOthers:
    'Revoke all other sessions? Other devices will be signed out.',
  authMethodLogin: 'Passkey sign-in',
  authMethodRecovery: 'Backup code',
  authMethodEnroll: 'Device pairing',
  noCredentials: 'No passkeys listed.',
  deviceNameLabel: 'Device name',
  credentialMulti: 'Synced (cloud)',
  credentialSingle: 'This device',
  credentialGeneric: 'Passkey',
  backupActiveSuffix: 'backup on',
  createdAt: (date) => `Created on ${date}`,
  lastUsed: (date) => `last used ${date}`,
  renameButton: 'Rename',
  removeButton: 'Remove',
  saveButton: 'Save',
  cancelButton: 'Cancel',
  backupCodesTitle: 'Backup codes',
  backupCodesBody:
    'Recovery alternative if you lose every device. Generating new codes invalidates the current unused ones.',
  regenerateCodesButton: 'Generate new codes',
  appearanceTitle: 'Appearance',
  preferencesTitle: 'Preferences on this device',
  preferencesBody:
    'Theme, language and session options are saved on this device only and do not sync.',
  sessionPreferencesTitle: 'Session on this device',
  syncStatus: 'Sync',
  neverSynced: 'Never synced',
};

const ptBR: Translations = {
  brandTagline: 'Uma sessão de cada vez. Sem senha, sem email.',
  loading: 'Carregando…',
  logout: 'Sair',
  hello: (name) => `Olá, ${name}`,
  fallbackUserName: 'Você',
  tabsLabel: 'Seções',
  newSessionSr: 'Nova sessão de foco',
  durationLabel: 'Duração',
  cancelledError: 'Operação cancelada ou expirada. Tente novamente.',
  passkeyExistsError:
    'Esta passkey já existe neste aparelho. Use Entrar para continuar.',
  secureContextError:
    'Passkeys exigem contexto seguro (HTTPS ou localhost) neste navegador.',
  abortedError: 'Operação cancelada.',
  offlineError: 'Sem conexão com o servidor. Tente de novo quando voltar a rede.',
  genericError: 'Algo deu errado. Tente novamente.',
  savedNotice: 'Sessão concluída. Bom trabalho.',
  endedNotice: 'Sessão encerrada e registrada.',
  confirmEndEarly: 'Encerrar a sessão agora? Ela mal começou.',
  confirmRemovePasskey: (name) => `Remover a passkey "${name}"?`,
  confirmRegenerateCodes:
    'Gerar novos códigos? Os códigos atuais não usados serão invalidados.',
  copyFailed: 'Não consegui copiar automaticamente. Selecione os códigos manualmente.',
  loginTitle: 'Entrar com passkey',
  savedPasskeySr: 'Passkey salva',
  autofillPlaceholder: 'Toque para usar sua passkey salva',
  loginButton: 'Entrar com passkey',
  waitingPasskey: 'Aguardando sua passkey…',
  recoveryDetailsSummary: 'Perdi meus dispositivos — usar código de backup',
  recoveryCodePlaceholder: 'XXXX-XXXX-XXXX-XXXX',
  pairingCodePlaceholder: 'XXXX-XXXX-XXXX',
  recoverySubmit: 'Recuperar',
  unsupportedTitle: 'Passkeys não suportadas neste navegador',
  unsupportedBody:
    'Use um navegador atual (Chrome, Edge, Firefox ou Safari) em HTTPS ou localhost. No celular, o Safari recente funciona com a origem deployada.',
  createAccountTitle: 'Criar sua conta',
  yourNameLabel: 'Como quer ser chamado?',
  yourNamePlaceholder: 'Seu nome',
  createPasskeyButton: 'Criar com passkey',
  createAccountHint:
    'Depois do cadastro, os próximos aparelhos são adicionados logado, nas configurações da conta.',
  codesTitle: 'Guarde seus códigos de backup',
  codesBody:
    'Sem email, estes códigos são sua única forma de recuperar a conta se perder todos os dispositivos. Tire uma foto ou guarde em local seguro — eles só aparecem agora.',
  copyCodes: 'Copiar códigos',
  copied: 'Copiado!',
  alreadySaved: 'Já guardei',
  temporaryAccessTitle: 'Acesso temporário',
  temporaryAccessBody:
    'Registre uma passkey neste aparelho para continuar. Isso vale para recuperação da conta ou para parear um aparelho novo.',
  registerNewPasskey: 'Registrar nova passkey',
  addDeviceTitle: 'Adicionar outro dispositivo',
  addDeviceBody:
    'Gere um código único e digite-o no aparelho novo para registrar a passkey dele na sua conta. O código expira em 10 minutos.',
  generateDeviceCode: 'Gerar código',
  deviceCodeExpires: (date) => `Expira às ${date}`,
  closeButton: 'Fechar',
  pairingDetailsSummary: 'Adicionar um aparelho novo — digitar código de pareamento',
  pairingSubmit: 'Continuar',
  tabFocus: 'Foco',
  tabHistory: 'Histórico',
  tabSettings: 'Configurações',
  tabAccount: 'Conta',
  themeLight: 'Claro',
  themeDark: 'Escuro',
  themeSystem: 'Sistema',
  languageTitle: 'Idioma',
  languageSystem: 'Sistema',
  languagePortuguese: 'Português (Brasil)',
  languageEnglish: 'Inglês',
  pause: 'Pausar',
  resume: 'Continuar',
  pausedWord: 'pausada',
  distractionButton: 'Distração +1',
  endButton: 'Encerrar',
  intentionFallback: 'Sessão de foco',
  elapsedOf: (elapsed, total) => `${elapsed} de ${total}`,
  distractions: (count) =>
    count === 1 ? '1 distração' : `${count} distrações`,
  intentionLabel: 'O que você vai concluir? (opcional)',
  intentionPlaceholder: 'Ex.: terminar a seção 3 do relatório',
  soundLabel: 'Som ao concluir',
  cleanScreenLabel: 'Tela limpa (tela cheia)',
  keepScreenAwake: 'Manter tela acesa',
  subjectLabel: 'Matéria',
  subjectNone: 'Sem matéria',
  subjectAll: 'Todas',
  newSubject: 'Nova matéria',
  newSubjectPlaceholder: 'Nome da matéria',
  createSubject: 'Criar',
  weekBySubject: 'Esta semana por matéria',
  noSessionsForSubject: 'Nenhuma sessão desta matéria ainda.',
  reviewsDueTitle: 'Para revisar hoje',
  scheduleReview: 'Agendar revisão',
  reviewScheduled: 'Revisão agendada',
  reviewAgain: 'De novo',
  reviewHard: 'Difícil',
  reviewGood: 'Bom',
  reviewEasy: 'Fácil',
  startReview: 'Iniciar sessão de revisão',
  ambienceLabel: 'Som de foco',
  ambienceOff: 'Desligado',
  ambienceRain: 'Chuva',
  ambienceOcean: 'Oceano',
  ambienceBrown: 'Ruído marrom',
  ambienceVolume: 'Volume',
  breaksEnabled: 'Pausas automáticas',
  breaksForFocus: (focus, breakDuration) =>
    `Pausa de ${breakDuration} para foco de ${focus}`,
  breakPhaseLabel: 'Pausa',
  skipBreak: 'Pular pausa',
  breakDoneNotice: 'Pausa concluída. Pronto para a próxima sessão?',
  breakSkippedNotice: 'Pausa pulada.',
  startFocus: (minutes) => `Começar foco · ${minutes} min`,
  customDurationSr: 'Duração personalizada em minutos',
  customDurationPlaceholder: 'Outro',
  formatDuration: (totalSeconds) => {
    const min = Math.round(totalSeconds / 60);
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const rest = min % 60;
    return rest === 0 ? `${h}h` : `${h}h ${rest}min`;
  },
  todayTitle: 'Hoje',
  todaySummary: (total, completed) =>
    `${total} ${total === 1 ? 'sessão' : 'sessões'} · ${completed} concluídas`,
  syncing: 'Sincronizando…',
  syncPending: (count) =>
    count === 1
      ? '1 sessão aguardando sincronização'
      : `${count} sessões aguardando sincronização`,
  syncAllSynced: 'Tudo sincronizado entre seus aparelhos',
  syncRetry: 'Tentar sincronizar',
  syncOffline: 'Offline. As mudanças ficam neste aparelho.',
  syncError: 'A sincronização falhou. Suas sessões continuam salvas aqui.',
  syncLastAttempt: (when) => `Última tentativa ${when}`,
  offlineModeTitle: 'Modo offline',
  offlineModeBody:
    'Você está offline. O timer e o histórico continuam funcionando com os dados salvos neste aparelho; conta, matérias e revisões ficam indisponíveis até reconectar.',
  offlineAction: 'Indisponível offline',
  customDurationInvalid: 'Informe minutos inteiros entre 1 e 1440.',
  startFocusInvalid: 'Corrija a duração para começar',
  historyTitle: 'Histórico',
  historyToday: (duration, count) =>
    `Hoje: ${duration} em ${count} ${count === 1 ? 'sessão' : 'sessões'}`,
  weeklySummary: (total, completed, average) =>
    `${total} nesta semana · ${completed} concluídas · média de ${average}/dia`,
  paginationPrevious: 'Anterior',
  paginationNext: 'Próxima',
  paginationPage: (current, total) => `Página ${current} de ${total}`,
  consistencyTitle: 'Consistência',
  currentStreak: (days) =>
    `Sequência atual: ${days} ${days === 1 ? 'dia' : 'dias'}`,
  longestStreak: (days) =>
    `Maior sequência: ${days} ${days === 1 ? 'dia' : 'dias'}`,
  dailyGoalLabel: 'Meta diária',
  dailyGoalProgress: (done, goal) => `${done} de ${goal} de meta`,
  dailyGoalMet: 'Meta diária atingida',
  heatmapLess: 'Menos',
  heatmapMore: 'Mais',
  monthSummary: (activeDays, monthLabel) =>
    `${activeDays} ${activeDays === 1 ? 'dia ativo' : 'dias ativos'} em ${monthLabel}`,
  historyEmpty: 'Nenhuma sessão ainda. Sua primeira sessão aparece aqui.',
  completedWord: 'concluída',
  partialWord: 'parcial',
  syncedBadge: 'Sincronizada',
  pendingBadge: 'Aguardando sync',
  accountTitle: 'Sua conta',
  accountIntro: (name) =>
    `${name} · sem senha e sem email — sua identidade são suas passkeys.`,
  addPasskeyButton: 'Adicionar passkey deste aparelho',
  addPasskeyHint:
    'Registre a biometria ou a chave de segurança deste aparelho na sua conta.',
  credentialsTitle: 'Passkeys registradas',
  sessionsTitle: 'Dispositivos conectados',
  sessionsBody:
    'Aparelhos com sessão ativa na sua conta. Revogue qualquer um que você não reconheça.',
  noSessions: 'Nenhuma sessão ativa encontrada.',
  currentDevice: 'Este aparelho',
  unknownDevice: 'Dispositivo desconhecido',
  revokeSession: 'Revogar',
  revokeOthers: 'Revogar outras sessões',
  confirmRevokeSession: (label) =>
    `Revogar a sessão em ${label}? Esse aparelho será desconectado.`,
  confirmRevokeOthers:
    'Revogar todas as outras sessões? Os outros aparelhos serão desconectados.',
  authMethodLogin: 'Entrada por passkey',
  authMethodRecovery: 'Código de backup',
  authMethodEnroll: 'Pareamento de dispositivo',
  noCredentials: 'Nenhuma passkey listada.',
  deviceNameLabel: 'Nome do dispositivo',
  credentialMulti: 'Sincronizada (nuvem)',
  credentialSingle: 'Deste aparelho',
  credentialGeneric: 'Passkey',
  backupActiveSuffix: 'backup ativo',
  createdAt: (date) => `Criada em ${date}`,
  lastUsed: (date) => `último uso ${date}`,
  renameButton: 'Renomear',
  removeButton: 'Remover',
  saveButton: 'Salvar',
  cancelButton: 'Cancelar',
  backupCodesTitle: 'Códigos de backup',
  backupCodesBody:
    'Alternativa de recuperação se você perder todos os aparelhos. Gerar novos invalida os códigos atuais não usados.',
  regenerateCodesButton: 'Gerar novos códigos',
  appearanceTitle: 'Aparência',
  preferencesTitle: 'Preferências deste aparelho',
  preferencesBody:
    'Tema, idioma e opções de sessão ficam salvos neste aparelho e não sincronizam.',
  sessionPreferencesTitle: 'Sessão neste aparelho',
  syncStatus: 'Sincronização',
  neverSynced: 'Nunca sincronizou',
};

export const translations: Record<Locale, Translations> = {
  'pt-BR': ptBR,
  en,
};

const LOCALE_KEY = 'sf.locale.v1';

export function loadLocalePreference(): LocalePreference {
  try {
    const raw = localStorage.getItem(LOCALE_KEY);
    return raw === 'pt-BR' || raw === 'en' || raw === 'system' ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function saveLocalePreference(preference: LocalePreference): void {
  try {
    localStorage.setItem(LOCALE_KEY, preference);
  } catch {
    // No persistence available: applies to this tab only.
  }
}

export function resolveLocale(preference: LocalePreference): Locale {
  if (preference === 'pt-BR' || preference === 'en') return preference;
  const language = navigator.language.toLowerCase();
  return language.startsWith('pt') ? 'pt-BR' : 'en';
}

export function applyLocale(preference: LocalePreference): Locale {
  const locale = resolveLocale(preference);
  document.documentElement.lang = locale;
  return locale;
}
