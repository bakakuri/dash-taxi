import { getSettings } from '@/lib/settings';
import PrintButton from './PrintButton';
import './poster.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'დასაბეჭდი პოსტერები — Dash Taxi', robots: { index: false } };

const Head = () => <div className="plogo"><span>D</span>Dash Taxi</div>;

export default async function PosterPage() {
  const { dispatcher_phone: phone } = await getSettings();
  return (
    <main className="posters">
      <PrintButton />
      <section className="poster">
        <Head />
        <h1>ტაქსი ერთ წუთში</h1>
        <p>დაასკანირე ტელეფონით და გამოიძახე.<br />ფასი ჩანს შეკვეთამდე.</p>
        <img src="/qr-site.svg" alt="QR: dashtaxi.online" />
        <b className="url">dashtaxi.online</b>
        {phone && <p className="tel">✆ {phone}</p>}
        <img className="pcar" src="/img/eco-big.webp" alt="" />
      </section>
      <section className="poster">
        <Head />
        <h1>გახდი მძღოლი</h1>
        <p>შენი მანქანა, შენი დრო.<br />დაასკანირე და შეავსე განაცხადი.</p>
        <img src="/qr-driver.svg" alt="QR: dashtaxi.online/driver" />
        <b className="url">dashtaxi.online/driver</b>
        {phone && <p className="tel">✆ {phone}</p>}
        <img className="pcar" src="/img/comfort.webp" alt="" />
      </section>
    </main>
  );
}
