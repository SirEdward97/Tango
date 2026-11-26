import F1ExplodedViewer from "@/components/F1ExplodedViewer";

export default function HomePage() {
  return (
    <main>
      <F1ExplodedViewer
        modelUrl="/models/2026_redbull_rb22.glb"
        title="Oracle Red Bull Racing RB22 — Vista Explosionada Interactiva"
      />
    </main>
  );
}
