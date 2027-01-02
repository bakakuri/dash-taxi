'use client';
// სახლის ან სამსახურის მისამართის შენახვა ანგარიშში.
import { useState } from 'react';
import AddressField from './AddressField';
import { api } from '@/lib/client';
import Icon from './Icon';

// [გასაღები, ხატულა, სახელი]
export const PLACE_KEYS = [['home', 'home', 'სახლი'], ['work', 'work', 'სამსახური']];

export default function PlaceSheet({ t, which, saved, current, onClose, onSaved }) {
  const [point, setPoint] = useState(saved ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [, icon, name] = PLACE_KEYS.find(([k]) => k === which);
  const save = async (value) => {
    setBusy(true); setError('');
    try { onSaved((await api('/api/passenger', { action: 'place', key: which, point: value })).places, value); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <div className="optsheet placesheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <h3 className="ih"><Icon name={icon} size={20} />{t(name)}</h3>
        <AddressField t={t} id={`place-${which}`} label={t('მისამართი')} dot="gold" value={point} onChoose={setPoint} />
        {current && current.label !== point?.label && <button type="button" className="pill here" onClick={() => setPoint(current)}><Icon name="locate" size={16} />{current.label}</button>}
        {error && <p className="error" role="alert">{t(error)}</p>}
        <button type="button" className="btn" disabled={!point || busy} onClick={() => save(point)}>{t('შენახვა')}</button>
        {saved && <button type="button" className="btn grey" disabled={busy} onClick={() => save(null)}>{t('წაშლა')}</button>}
      </div>
    </div>
  );
}
