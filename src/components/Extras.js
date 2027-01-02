import Icon from './Icon';
import { EXTRAS } from '@/lib/extras';

// შეკვეთის ნიშნები ეკრანზე: ხატულა და სახელი.
export default function Extras({ list, t = (x) => x }) {
  return (
    <span className="extralist">
      {EXTRAS.filter(([id]) => list?.includes(id)).map(([id, , label, icon]) => <span key={id}><Icon name={icon} size={16} /> {t(label)}</span>)}
    </span>
  );
}
