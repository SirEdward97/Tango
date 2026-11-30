import "./globals.css";

export const metadata = {
  title: "ALPHA — Geometría Instrumentada y Telemetría CAD en Tiempo Real",
  description:
    "Plataforma de inspección CAD en vista explosionada, correlación aerodinámica y telemetría estructural para ingeniería de competición.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;700&family=Inter:wght@200;300;400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
