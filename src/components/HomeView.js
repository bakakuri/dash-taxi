'use client';
import Logo from '@/components/Logo';
import LangSwitch from '@/components/LangSwitch';
import InstallPrompt from '@/components/InstallPrompt';
import { useT } from '@/lib/i18n';

const SERVICES = [
  ['ტაქსი ქალაქში', 'გამოძახება რამდენიმე შეხებით, ფასი ჩანს შეკვეთამდე.', 'eco', 'taxi'],
  ['აეროპორტის ტრანსფერი', 'წინასწარი ჯავშანი და ფიქსირებული ფასი.', 'van', 'airport'],
  ['ქალაქთაშორისი', 'თბილისი, ბათუმი, ქუთაისი და სხვა მიმართულებები.', 'comfort', 'intercity'],
  ['მიწოდება', 'ამანათი და საბუთები კურიერით იმავე დღეს.', 'van', 'delivery'],
  ['საათობრივი ქირაობა', 'მანქანა მძღოლით რამდენიმე საათით.', 'comfort', 'hourly'],
  ['კორპორატიული', 'კომპანიის ანგარიში, ლიმიტები და ერთიანი ინვოისი.', 'business', 'corporate'],
  ['ადგილი მანქანაში', 'ქალაქთაშორისი რეისი: დაჯავშნე ერთი ადგილი და გაიყავი ხარჯი.', 'eco', 'rides'],
  ['ფასები', 'ტარიფები და ფიქსირებული ფასები სოფლებში.', 'comfort', 'prices'],
];
const STEPS = [
  ['მიუთითე მისამართი', 'საიდან და სად მიდიხარ. აირჩიე სიიდან ან პირდაპირ რუკაზე.'],
  ['აირჩიე ტარიფი', 'ნახე ფასი შეკვეთამდე და დააჭირე ღილაკს.'],
  ['იმგზავრე', 'თვალი ადევნე მანქანას რუკაზე, ბოლოს შეაფასე მძღოლი.'],
];

// „ჩვენ შესახებ“ გვერდი: სერვისები, მძღოლობა, როგორ მუშაობს.
export default function HomeView() {
  const { t } = useT();
  const marquee = `${['ტაქსი ქალაქში', 'აეროპორტი', 'ქალაქთაშორისი', 'მიწოდება', 'საათობრივი ქირაობა', 'კორპორატიული'].map(t).join(' ● ')} ●`;
  return (
    <>
      <header className="top">
        <Logo />
        <nav><a href="#services">{t('სერვისები')}</a><a href="/rides">{t('რეისები')}</a><a href="/prices">{t('ფასები')}</a><a href="/profile">{t('პროფილი')}</a><a href="/driver">{t('მძღოლებისთვის')}</a><a href="#how">{t('როგორ მუშაობს')}</a></nav>
        <LangSwitch />
        <a className="dark" href="/driver">{t('მძღოლის შესვლა')}</a>
      </header>
      <main>
        <section className="band intro">
          <h1>{t('ტაქსი ერთ წუთში')}</h1>
          <img src="/img/hero-big.webp" alt="" />
          <a className="btn" href="/">{t('ტაქსის გამოძახება')}</a>
        </section>
        <div className="marqwrap" aria-hidden="true">
          <div className="marq">{[0, 1, 2, 3].map((i) => <span key={i}>{marquee}</span>)}</div>
        </div>
        <section className="band" id="services">
          <h2>{t('ერთი სერვისი ყველა გზისთვის')}</h2>
          <div className="grid">
            {SERVICES.map(([title, desc, car, kind]) => (
              <a key={title} className="service" href={['rides', 'prices'].includes(kind) ? `/${kind}` : `/?s=${kind}`}>
                <img src={`/img/${car}.webp`} alt="" loading="lazy" />
                <h3>{t(title)} →</h3>
                <p>{t(desc)}</p>
              </a>
            ))}
          </div>
        </section>
        <section className="band drivers">
          <div>
            <h2>{t('გახდი Dash Taxi-ს მძღოლი')}</h2>
            <p>{t('მუშაობ როცა გინდა. შეკვეთები და შემოსავალი ერთ კაბინეტში.')}</p>
            <a className="btn dark" href="/driver">{t('განაცხადის შევსება')}</a>
          </div>
          <div className="bigcar">
            <div className="bob">
              <img src="/img/eco-big.webp" alt="" />
              <img src="/img/wheel1.webp" alt="" className="wheel w1" />
              <img src="/img/wheel2.webp" alt="" className="wheel w2" />
            </div>
            <div className="lane" />
          </div>
        </section>
        <section className="band" id="how">
          <h2>{t('როგორ მუშაობს')}</h2>
          <ol className="grid steps">
            {STEPS.map(([title, desc]) => <li key={title}><h3>{t(title)}</h3><p>{t(desc)}</p></li>)}
          </ol>
        </section>
      </main>
      <InstallPrompt apk="/dashtaxi.apk" />
      <footer><Logo /><span>dashtaxi.online</span><a href="/prices">{t('ფასები')}</a><a href="/rides">{t('რეისები')}</a><a href="/profile">{t('პროფილი')}</a><a href="/terms">{t('წესები და კონფიდენციალურობა')}</a><a href="/dashtaxi.apk" download>{t('Android აპი')}</a><a href="/admin">{t('ადმინისტრატორი')}</a></footer>
    </>
  );
}
