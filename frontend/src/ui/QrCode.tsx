import qrcode from "qrcode-generator";

/** The dark modules of a QR code for `text`, as one SVG path in module units. */
export function qrPath(text: string): { size: number; d: string } {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  let d = "";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (code.isDark(row, col)) d += `M${col} ${row}h1v1h-1z`;
    }
  }
  return { size: count, d };
}

const QUIET = 4;

/** Dark on white in both themes, with the standard quiet zone, so phone cameras read it. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, d } = qrPath(text);
  const box = size + QUIET * 2;
  return (
    <svg className="qr-code" viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x={-QUIET} y={-QUIET} width={box} height={box} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
