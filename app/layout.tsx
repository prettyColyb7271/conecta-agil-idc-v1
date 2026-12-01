import type { Metadata } from "next";
import "./globals.css";
import "./tema-oscuro.css";
import { PrefsProvider } from "@/components/prefs";
import { getIdioma } from "@/lib/i18n/servidor";

export const metadata: Metadata = {
  title: "Conecta Ágil | IDC Sistemas Eléctricos",
  description: "Gestión de trámites ante CFE",
};

export const instant = false;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const idioma = await getIdioma();
  return (
    <html lang={idioma} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: 'try{if(localStorage.getItem("conecta-tema")==="oscuro")document.documentElement.setAttribute("data-tema","oscuro")}catch(e){}' }} />
      </head>
      <body>
        <PrefsProvider idiomaInicial={idioma}>{children}</PrefsProvider>
      </body>
    </html>
  );
}
