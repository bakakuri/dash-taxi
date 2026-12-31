'use client';
export default function PrintButton() {
  return <button type="button" className="btn printbtn" onClick={() => window.print()}>🖨 დაბეჭდვა</button>;
}
