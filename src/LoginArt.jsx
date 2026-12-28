// The drawn parking lot beside the login form: green bays are open, the rest have cars.
import React from "react";

const OPEN = new Set(["0-1", "0-4", "1-2", "1-5", "2-0", "2-3"]);
const CARS = ["#E6ECF8", "#8FB4FF", "#5577B5", "#C9D6F0"];

export default function LoginArt({ rows = 3, cols = 6 }) {
  const W = 70, H = 120, LANE = 56;
  const bays = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * W, y = r * (H + LANE), open = OPEN.has(`${r}-${c}`);
    bays.push(
      <g key={`${r}-${c}`} transform={`translate(${x} ${y})`}>
        {open && <rect x="5" y="4" width={W - 10} height={H - 8} rx="8" fill="#22C55E" />}
        {!open && (
          <g>
            <rect x="14" y="13" width="42" height="94" rx="14" fill={CARS[(r * 5 + c * 3) % 4]} />
            <rect x="19" y="36" width="32" height="17" rx="5" fill="#0B2350" />
            <rect x="19" y="82" width="32" height="11" rx="4" fill="#0B2350" />
          </g>
        )}
        <path d={`M0 0V${H}`} stroke="#fff" strokeWidth="3" />
        {c === cols - 1 && <path d={`M${W} 0V${H}`} stroke="#fff" strokeWidth="3" />}
      </g>
    );
  }
  return (
    <svg viewBox={`-3 0 ${W * cols + 6} ${rows * H + (rows - 1) * LANE}`} role="img" aria-label="Parking lot with open spots in green" style={{ display: "block", width: "100%", height: "auto" }}>{bays}</svg>
  );
}
