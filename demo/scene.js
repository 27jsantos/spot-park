// Draws a pretend camera picture of a parking lot. taken = list of true/false, one per spot.
const COLORS = ["#dfe4ea", "#2f3640", "#8d99a8", "#b33a3a", "#3c5a8c", "#59626d", "#f2f2ee", "#47515c"];
export const WIDTH = 900, HEIGHT = 506;

// Where every spot is: rows get bigger toward the camera. Rows touch in pairs, with a driving lane between pairs.
export function spotBoxes(count, rows) {
  const out = [], per = Math.ceil(count / rows);
  let base = 268;
  for (let r = 0; r < rows; r++) {
    const near = rows === 1 ? 1 : r / (rows - 1), wide = 560 + near * 300;
    const w = wide / per, h = Math.min(w * 0.78, 44 + near * 22);
    base += r ? h * (r % 2 ? 1.1 : 1.75) : 0;
    for (let i = 0; i < Math.min(per, count - r * per); i++) out.push([450 - wide / 2 + i * w + w * 0.05, base - h, 450 - wide / 2 + (i + 1) * w - w * 0.05, base]);
  }
  return out;
}
function car([x1, y1, x2, y2], color) {
  const w = x2 - x1, h = y2 - y1, X = (k) => (x1 + w * k).toFixed(1), Y = (k) => (y1 + h * k).toFixed(1);
  return `<ellipse cx="${X(0.5)}" cy="${Y(0.95)}" rx="${w * 0.5}" ry="${h * 0.1}" fill="#1b1e22" opacity=".6"/>
<path d="M${X(0.12)} ${Y(0.5)}Q${X(0.2)} ${Y(0.08)} ${X(0.32)} ${Y(0.06)}H${X(0.68)}Q${X(0.8)} ${Y(0.08)} ${X(0.88)} ${Y(0.5)}L${X(0.93)} ${Y(0.58)}V${Y(0.86)}H${X(0.07)}V${Y(0.58)}Z" fill="${color}"/>
<path d="M${X(0.2)} ${Y(0.46)}L${X(0.31)} ${Y(0.15)}H${X(0.69)}L${X(0.8)} ${Y(0.46)}Z" fill="#1c2836"/>
<path d="M${X(0.25)} ${Y(0.44)}L${X(0.34)} ${Y(0.18)}H${X(0.45)}L${X(0.36)} ${Y(0.44)}Z" fill="#fff" opacity=".18"/>
<path d="M${X(0.09)} ${Y(0.6)}h${w * 0.16}v${h * 0.1}h-${w * 0.16}ZM${X(0.75)} ${Y(0.6)}h${w * 0.16}v${h * 0.1}h-${w * 0.16}Z" fill="#fff3d6"/>
<path d="M${X(0.3)} ${Y(0.62)}H${X(0.7)}V${Y(0.72)}H${X(0.3)}Z" fill="#14181d" opacity=".75"/>
<path d="M${X(0.1)} ${Y(0.84)}h${w * 0.15}v${h * 0.12}h-${w * 0.15}ZM${X(0.75)} ${Y(0.84)}h${w * 0.15}v${h * 0.12}h-${w * 0.15}Z" fill="#101215"/>`;
}
export function scene(boxes, taken, seed) {
  const rand = (n) => { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5; return v - Math.floor(v); };
  let trees = "";
  for (let i = 0; i < 46; i++) { const x = i * 20 + rand(i) * 16, r = 22 + rand(i + 50) * 30; trees += `<ellipse cx="${x.toFixed(0)}" cy="${(182 - r * 0.6).toFixed(0)}" rx="${(r * 0.8).toFixed(0)}" ry="${r.toFixed(0)}" fill="${["#33452f", "#42573a", "#2a3a2b", "#4f5f3e"][i % 4]}"/>`; }
  const bx = 120 + rand(9) * 420;
  let windows = "";
  for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) windows += `<rect x="${bx + 12 + c * 26}" y="${76 + r * 32}" width="14" height="17" fill="${rand(r * 9 + c) > 0.6 ? "#f4dfa8" : "#56687c"}"/>`;
  const lines = boxes.map(([x1, y1, x2, y2]) => { const g = (x2 - x1) * 0.055; return `<path d="M${x1 - g} ${y1 + 6}L${x1 - g * 1.6} ${y2 + 3}M${x2 + g} ${y1 + 6}L${x2 + g * 1.6} ${y2 + 3}" stroke="#e9ecef" stroke-width="2"/>`; }).join("");
  const cars = boxes.map((b, i) => (taken[i] ? car(b, COLORS[Math.floor(rand(i + 200) * COLORS.length)]) : "")).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#9dbbe0"/><stop offset="1" stop-color="#eef0ea"/></linearGradient><linearGradient id="a" x2="0" y2="1"><stop stop-color="#6b7077"/><stop offset="1" stop-color="#4a4e55"/></linearGradient></defs>
<rect width="900" height="230" fill="url(#s)"/>${`<rect x="${bx}" y="60" width="252" height="130" fill="#b9a48c"/>${windows}`}${trees}<rect y="180" width="900" height="20" fill="#5d6f4a"/><rect y="196" width="900" height="8" fill="#b9bcbf"/><rect y="204" width="900" height="302" fill="url(#a)"/>${lines}${cars}</svg>`;
  return "data:image/svg+xml;base64," + btoa(svg);
}
