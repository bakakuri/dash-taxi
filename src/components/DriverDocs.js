'use client';
import { useState } from 'react';
import { api } from '@/lib/client';

export const DOCS = [['selfie', 'სახის ფოტო'], ['license', 'მართვის მოწმობა'], ['car', 'მანქანის ფოტო'], ['registration', 'ტექპასპორტი']];

// ტელეფონის დიდი ფოტო გაგზავნამდე პატარავდება და JPEG-ად გარდაიქმნება.
async function toJpeg(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('ეს ფაილი ფოტოდ ვერ წავიკითხე. აირჩიე JPG ან PNG.'); });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
}

export default function DriverDocs({ docs, reload }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const upload = async (kind, file) => {
    if (!file) return;
    setBusy(kind); setError('');
    try { await api('/api/driver/docs', { kind, data: await toJpeg(file) }); await reload(); }
    catch (e) { setError(e.message); }
    setBusy('');
  };
  return (
    <div className="docs">
      {DOCS.map(([kind, label]) => (
        <label key={kind} className={docs.includes(kind) ? 'done' : ''}>
          <span>{docs.includes(kind) ? '✓' : '＋'} {label}</span>
          <small>{busy === kind ? 'იტვირთება…' : docs.includes(kind) ? 'ატვირთულია, შესაცვლელად დააჭირე' : 'გადაუღე ან აირჩიე ფოტო'}</small>
          <input type="file" accept="image/*" disabled={!!busy} onChange={(e) => { upload(kind, e.target.files[0]); e.target.value = ''; }} />
        </label>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
