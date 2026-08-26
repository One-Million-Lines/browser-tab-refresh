import enMessages from '../../public/_locales/en/messages.json';

type I18nApi = { getMessage(key: string, substitutions?: string | string[]): string };
type Messages = Record<string, { message: string }>;

function api(): I18nApi | undefined {
  const g = globalThis as { browser?: { i18n?: I18nApi }; chrome?: { i18n?: I18nApi } };
  return g.browser?.i18n ?? g.chrome?.i18n;
}

function fallbackMessage(key: string, substitutions?: string | string[]): string {
  const raw = (enMessages as Messages)[key]?.message ?? key;
  const values = Array.isArray(substitutions)
    ? substitutions
    : substitutions === undefined
      ? []
      : [substitutions];
  return values.reduce((text, value, index) => text.replaceAll(`$${index + 1}`, value), raw);
}

export function t(key: string, substitutions?: string | string[]): string {
  return api()?.getMessage(key, substitutions) || fallbackMessage(key, substitutions);
}
