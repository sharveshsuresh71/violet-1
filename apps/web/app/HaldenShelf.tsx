"use client";
/* Halden product shelf on the Tasks page. Each vessel still is loaded through the image proxy,
   its green backdrop is keyed out in the browser, and the card tilts in 3D toward the pointer.
   Opening a card shows its name, copy and price. */
import { useEffect, useState, type PointerEvent as RPE } from "react";

const CDN = "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/";
const proxy = (file: string, w: number) =>
  `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent(CDN + file)}&w=${w}&q=90`;

const PRODUCTS = [
  { key: "bottle", name: "Sora Vase", price: "£180", file: "hf_20261128_094908_429bbe89-9629-4a3c-b0c3-ed0fc38936e4.png", copy: "Sora is thrown tall and slender from red terracotta, then burnished by hand until the clay holds a low sheen." },
  { key: "moon", name: "Ora Jar", price: "£240", file: "hf_20261128_094912_71a0174d-b10d-4155-a245-b1f02f96e34a.png", copy: "Ora is thrown by hand from iron-flecked stoneware and fired twice, until the glaze runs like weather on stone." },
  { key: "amphora", name: "Vela Urn", price: "£320", file: "hf_20261128_094917_c15ce17c-37e9-4139-8934-804c1213126f.png", copy: "Vela is ribbed with a wooden comb while the clay is still soft, then dipped in a tenmoku glaze that pools dark in every groove." },
  { key: "bowl", name: "Nami Bowl", price: "£150", file: "hf_20261128_094921_2e786694-467d-40a9-82fd-e07c615615b8.png", copy: "Nami is pinched from a single ball of clay, its rim left to wave the way the hand made it." },
];

/* Keys out the chroma-green backdrop (green minus the other channels), as in the spec's shader. */
function useKeyed(src: string) {
  const [out, setOut] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const sc = Math.min(1, 640 / img.naturalWidth);
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      const x = c.getContext("2d"); if (!x) return;
      x.drawImage(img, 0, 0, c.width, c.height);
      try {
        const d = x.getImageData(0, 0, c.width, c.height); const p = d.data;
        for (let i = 0; i < p.length; i += 4) {
          const r = p[i], g = p[i + 1], b = p[i + 2];
          const dg = g - Math.max(r, b);
          const a = dg <= 60 ? 255 : dg >= 120 ? 0 : Math.round(255 * (1 - (dg - 60) / 60));
          p[i + 3] = Math.min(p[i + 3], a);
          p[i + 1] = Math.min(g, Math.max(r, b) * 0.96);
        }
        x.putImageData(d, 0, 0);
        if (!dead) setOut(c.toDataURL("image/png"));
      } catch { if (!dead) setOut(src); }
    };
    img.onerror = () => { if (!dead) setOut(null); };
    img.src = src;
    return () => { dead = true; };
  }, [src]);
  return out;
}

function ProductCard({ p, onOpen }: { p: (typeof PRODUCTS)[number]; onOpen: () => void }) {
  const img = useKeyed(proxy(p.file, 640));
  const tilt = (e: RPE<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    e.currentTarget.style.setProperty("--rx", `${(-y * 14).toFixed(2)}deg`);
    e.currentTarget.style.setProperty("--ry", `${(x * 14).toFixed(2)}deg`);
  };
  const untilt = (e: RPE<HTMLButtonElement>) => { e.currentTarget.style.setProperty("--rx", "0deg"); e.currentTarget.style.setProperty("--ry", "0deg"); };
  return (
    <button className="halden-card" onClick={onOpen} onPointerMove={tilt} onPointerLeave={untilt} aria-label={`${p.name}, ${p.price}`}>
      <span className="halden-art">{img ? <img src={img} alt="" /> : <span className="halden-wait">…</span>}</span>
      <span className="halden-name">{p.name}</span>
      <span className="halden-price">{p.price}</span>
    </button>
  );
}

export function HaldenShelf() {
  const [sel, setSel] = useState<string | null>(null);
  const p = PRODUCTS.find((x) => x.key === sel);
  return (
    <section className="halden-shelf" aria-label="Featured vessels">
      <div className="halden-row">{PRODUCTS.map((x) => <ProductCard key={x.key} p={x} onOpen={() => setSel(x.key)} />)}</div>
      {p && (
        <div className="halden-detail" role="dialog" aria-label={p.name}>
          <h3>{p.name}</h3><p>{p.copy}</p>
          <div className="halden-price">{p.price}</div>
          <button onClick={() => setSel(null)}>Close</button>
        </div>
      )}
    </section>
  );
}
