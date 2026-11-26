import "./globals.css";

export const metadata = {
  title: "F1 RB22 — Vista Explosionada 3D (Next.js + Three.js)",
  description:
    "Visor interactivo en vista explosionada (0% - 100%) con Three.js, RoomEnvironment, OrbitControls y Raycaster.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
