import type { FiatCurrency } from "./fiat-currency";

export const PROFILE_LANGUAGES = ["en", "ro", "tl"] as const;
export type ProfileLanguage = (typeof PROFILE_LANGUAGES)[number];

export const PROFILE_LANGUAGE_NAMES: Record<ProfileLanguage, string> = {
  en: "English",
  ro: "Română",
  tl: "Tagalog",
};

export const PROFILE_LABELS = {
  en: {
    profile: "Profile", permissions: "Permissions", photo: "Change Profile Photo",
    documents: "Verify Documents", apply: "Apply for Role", approvals: "Admin Approvals",
    verifyEmail: "Verify email address", privacy: "Privacy & Data Use",
    notifications: "Notification preferences", support: "Support", language: "Profile language",
    loading: "Loading language", saving: "Saving language…", saved: "Profile language saved.",
    unavailable: "Profile language is unavailable.", retry: "Retry",
    saveFailed: "The language could not be saved. Try again.",
    logout: "Logout", logoutMessage: "Are you sure you want to sign out?",
    cancel: "Cancel", signOut: "Sign Out",
  },
  ro: {
    profile: "Profil", permissions: "Permisiuni", photo: "Schimbă fotografia de profil",
    documents: "Verifică documentele", apply: "Solicită un rol", approvals: "Aprobări administrative",
    verifyEmail: "Verifică adresa de e-mail", privacy: "Confidențialitate și utilizarea datelor",
    notifications: "Preferințe pentru notificări", support: "Asistență", language: "Limba profilului",
    loading: "Se încarcă limba", saving: "Se salvează limba…", saved: "Limba profilului a fost salvată.",
    unavailable: "Limba profilului nu este disponibilă.", retry: "Încearcă din nou",
    saveFailed: "Limba nu a putut fi salvată. Încearcă din nou.",
    logout: "Deconectare", logoutMessage: "Sigur vrei să te deconectezi?",
    cancel: "Anulează", signOut: "Deconectează-te",
  },
  tl: {
    profile: "Profile", permissions: "Mga pahintulot", photo: "Palitan ang larawan sa profile",
    documents: "Beripikahin ang mga dokumento", apply: "Mag-apply para sa tungkulin", approvals: "Mga pag-apruba ng admin",
    verifyEmail: "Beripikahin ang email address", privacy: "Privacy at paggamit ng data",
    notifications: "Mga setting ng abiso", support: "Suporta", language: "Wika ng profile",
    loading: "Kinukuha ang wika", saving: "Sine-save ang wika…", saved: "Na-save ang wika ng profile.",
    unavailable: "Hindi makuha ang wika ng profile.", retry: "Subukan muli",
    saveFailed: "Hindi na-save ang wika. Subukan muli.",
    logout: "Pag-sign out", logoutMessage: "Sigurado ka bang gusto mong mag-sign out?",
    cancel: "Kanselahin", signOut: "Mag-sign out",
  },
} satisfies Record<ProfileLanguage, Record<string, string>>;

type DisplayCurrencyLabels = {
  title: string;
  priceExplanation: string;
  suggestedPeso: string;
  noPreference: string;
  names?: Record<FiatCurrency, string>;
  unavailable: string;
  loading: string;
  save: string;
  saving: string;
  saved: string;
  changed: string;
  checking: string;
  saveFailed: string;
};

export const DISPLAY_CURRENCY_LABELS: Record<ProfileLanguage, DisplayCurrencyLabels> = {
  en: {
    title: "Display currency",
    priceExplanation: "Prices show the seller’s original currency. Currency conversion is unavailable.",
    suggestedPeso: "Suggested for your device region: PHP.",
    noPreference: "No preference",
    unavailable: "Display currency is unavailable.",
    loading: "Loading display currency",
    save: "Save display currency",
    saving: "Saving…",
    saved: "Display currency saved.",
    changed: "The saved preference changed. Review it and try again.",
    checking: "Save could not be confirmed. Checking the saved preference…",
    saveFailed: "Display currency could not be saved. Try again.",
  },
  ro: {
    title: "Moneda de afișare",
    priceExplanation: "Prețurile sunt afișate în moneda originală a vânzătorului. Conversia valutară nu este disponibilă.",
    suggestedPeso: "Monedă sugerată pentru regiunea dispozitivului: PHP.",
    noPreference: "Fără preferință",
    names: { PHP: "Peso filipinez", EUR: "Euro", USD: "Dolar american", RON: "Leu românesc" },
    unavailable: "Moneda de afișare nu este disponibilă.",
    loading: "Se încarcă moneda de afișare",
    save: "Salvează moneda de afișare",
    saving: "Se salvează…",
    saved: "Moneda de afișare a fost salvată.",
    changed: "Preferința salvată s-a schimbat. Verific-o și încearcă din nou.",
    checking: "Salvarea nu a putut fi confirmată. Se verifică preferința salvată…",
    saveFailed: "Moneda de afișare nu a putut fi salvată. Încearcă din nou.",
  },
  tl: {
    title: "Pera para sa pagpapakita",
    priceExplanation: "Ipinapakita ang mga presyo sa orihinal na pera ng nagbebenta. Hindi available ang conversion ng pera.",
    suggestedPeso: "Iminumungkahing pera para sa rehiyon ng device: PHP.",
    noPreference: "Walang pinili",
    names: { PHP: "Pisong Pilipino", EUR: "Euro", USD: "Dolyar ng Estados Unidos", RON: "Leu ng Romania" },
    unavailable: "Hindi makuha ang pera para sa pagpapakita.",
    loading: "Kinukuha ang pera para sa pagpapakita",
    save: "I-save ang pera para sa pagpapakita",
    saving: "Sine-save…",
    saved: "Na-save ang pera para sa pagpapakita.",
    changed: "Nagbago ang naka-save na setting. Suriin ito at subukan muli.",
    checking: "Hindi nakumpirma ang pag-save. Sinusuri ang naka-save na setting…",
    saveFailed: "Hindi na-save ang pera para sa pagpapakita. Subukan muli.",
  },
};
