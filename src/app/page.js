import Logo from '@/components/Logo';
import OrderSection from '@/components/OrderCard';

const SERVICES = [
  ['ტაქსი ქალაქში', 'გამოძახება რამდენიმე შეხებით, ფასი ჩანს შეკვეთამდე.', 'eco', false],
  ['აეროპორტის ტრანსფერი', 'წინასწარი ჯავშანი და ფიქსირებული ფასი.', 'van', true],
  ['ქალაქთაშორისი', 'თბილისი, ბათუმი, ქუთაისი და სხვა მიმართულებები.', 'comfort', true],
  ['მიწოდება', 'ამანათი და საბუთები კურიერით იმავე დღეს.', 'van', true],
  ['საათობრივი ქირაობა', 'მანქანა მძღოლით რამდენიმე საათით.', 'comfort', true],
  ['კორპორატიული', 'კომპანიის ანგარიში, ლიმიტები და ერთიანი ინვოისი.', 'business', true],
];
const STEPS = [
  ['მიუთითე მისამართი', 'საიდან და სად მიდიხარ. აირჩიე სიიდან ან პირდაპირ რუკაზე.'],
  ['აირჩიე ტარიფი', 'ნახე ფასი შეკვეთამდე და დააჭირე ღილაკს.'],
  ['იმგზავრე', 'თვალი ადევნე მანქანას რუკაზე, ბოლოს შეაფასე მძღოლი.'],
];
const MARQUEE = 'ტაქსი ქალაქში ● აეროპორტი ● ქალაქთაშორისი ● მიწოდება ● საათობრივი ქირაობა ● კორპორატიული ●';

export default function Home() {
  return (
    <>
      <header className="top">
        <Logo />
        <nav><a href="#services">სერვისები</a><a href="/driver">მძღოლებისთვის</a><a href="#how">როგორ მუშაობს</a></nav>
        <a className="dark" href="/driver">მძღოლის შესვლა</a>
      </header>
      <main>
        <OrderSection />
        <div className="marqwrap" aria-hidden="true">
          <div className="marq">{[0, 1, 2, 3].map((i) => <span key={i}>{MARQUEE}</span>)}</div>
        </div>
        <section className="band" id="services">
          <h2>ერთი სერვისი ყველა გზისთვის</h2>
          <div className="grid">
            {SERVICES.map(([title, desc, car, soon]) => (
              <article key={title} className="service">
                <img src={`/img/${car}.webp`} alt="" loading="lazy" />
                <h3>{title} {soon && <em>მალე</em>}</h3>
                <p>{desc}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="band drivers">
          <div>
            <h2>გახდი Dash Taxi-ს მძღოლი</h2>
            <p>მუშაობ როცა გინდა. შეკვეთები და შემოსავალი ერთ კაბინეტში.</p>
            <a className="btn dark" href="/driver">განაცხადის შევსება</a>
          </div>
          <div className="bigcar">
            <div className="bob">
              <img src="/img/eco-big.webp" alt="ყვითელი ტაქსი" />
              <img src="/img/wheel1.webp" alt="" className="wheel w1" />
              <img src="/img/wheel2.webp" alt="" className="wheel w2" />
            </div>
            <div className="lane" />
          </div>
        </section>
        <section className="band" id="how">
          <h2>როგორ მუშაობს</h2>
          <ol className="grid steps">
            {STEPS.map(([title, desc]) => <li key={title}><h3>{title}</h3><p>{desc}</p></li>)}
          </ol>
        </section>
      </main>
      <footer><Logo /><span>dashtaxi.online</span><a href="/admin">ადმინისტრატორი</a></footer>
    </>
  );
}
