"use client";

import { diccionarios } from "@/lib/i18n";
import { usePrefs } from "@/components/prefs";

export function useT() {
  const { lang } = usePrefs();
  return { idioma: lang, t: diccionarios[lang] };
}
