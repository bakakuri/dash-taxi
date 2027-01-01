'use client';
import { useEffect, useState } from 'react';

// Android-ის ბრაუზერში აპის ჩამოტვირთვა; თავად აპებში არ ჩანს.
export default function AppLink({ href }) {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(/Android/.test(navigator.userAgent) && !window.DashDriver && !window.DashAdmin && !window.DashClient), []);
  return show && <a className="btn grey" href={href} download>📱 ჩამოტვირთე Android აპი</a>;
}
