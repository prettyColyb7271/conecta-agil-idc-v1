import type { Metadata } from "next";
import "./globals.css";
import "./tema-oscuro.css";
import { PrefsProvider } from "@/components/prefs";

export const metadata: Metadata = {
  title: "Conecta Ágil | IDC Sistemas Eléctricos",
  description: "Gestión de trámites ante CFE",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: 'try{if(localStorage.getItem("conecta-tema")==="oscuro")document.documentElement.setAttribute("data-tema","oscuro")}catch(e){}' }} />
      </head>
      <body>
        <PrefsProvider>{children}</PrefsProvider>
      </body>
    </html>
  );
}
