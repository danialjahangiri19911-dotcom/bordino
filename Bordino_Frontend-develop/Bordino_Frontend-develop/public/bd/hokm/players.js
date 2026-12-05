'use strict';
const HokmPlayers=(()=>{
  // Each pair represents one person, independently of the spelling displayed.
  const names=`
    آراد/Arad آرش/Arash آرمان/Arman آرمین/Armin آرشام/Arsham آرشیا/Arshiya آرتین/Artin آبتین/Abtin آریا/Arya آریامن/Aryaman
    کیان/Kian آریوبرزن/Ariobarzan کامیار/Kamyar آرتا/Arta کامبیز/Kambiz آرشا/Arsha کامران/Kamran آرسام/Arsam آروین/Arvin آراز/Araz
    کیانوش/Kianoush آرتابان/Artaban کیوان/Keyvan آرین/Aryan آریو/Ariyo کاوه/Kaveh آزاد/Azad کامشاد/Kamshad کیومرث/Kiyoumars کوروش/Kourosh
    بابک/Babak بامداد/Bamdad باربد/Barbod مانی/Mani بامشاد/Bamshad بردیا/Bardiya برزو/Borzu برزین/Barzin بزرگمهر/Bozorgmehr بکتاش/Bektash
    بهنام/Behnam بهروز/Behrouz بهرام/Bahram بهزاد/Behzad بهمن/Bahman بهداد/Behdad بهبد/Behbod بهشاد/Behshad بهیار/Behyar بهتاش/Behtash
    بهراد/Behrad بهفر/Behfar بهکیش/Behkish به‌آیین/Behayin پدرام/Pedram پاشا/Pasha پارسا/Parsa پارسیا/Parsia پوریا/Pourya پویا/Pooya
    پویان/Pooyan پیام/Payam پیمان/Peyman پندار/Pendar پژمان/Pejman پژواک/Pejvak پشوتن/Pashootan پیروز/Pirooz امیرحسین/Amirhossein پناه/Panah
    تورج/Touraj تهمتن/Tahamtan تهمورث/Tahmoures علیار/Aliyar امیر/Amir جاوید/Javid جاویدان/Javidan جهان/Jahan جهانگیر/Jahangir جهانبخش/Jahanbakhsh
    جهانشاه/Jahanshah امیرمحمد/Amirmohammad محمد/Mohammad جمشید/Jamshid جلال/Jalal جواد/Javad جعفر/Jafar جابر/Jaber جمال/Jamal جلیل/Jalil
    حامد/Hamed حمید/Hamid حمیدرضا/Hamidreza حبیب/Habib حبیب‌الله/Habibollah حسام/Hesam حسام‌الدین/Hesameddin حسین/Hossein حسن/Hassan حجت/Hojjat
    حافظ/Hafez حامی/Hami حنیف/Hanif حیدر/Heydar حاتم/Hatam محمدرضا/Mohammadreza خسرو/Khosrow خداداد/Khodadad مجید/Majid خلیل/Khalil
    داریوش/Dariush دارا/Dara داراب/Darab مازیار/Maziar دانیال/Daniyal داوود/Davood میلاد/Milad دانا/Dana دلاور/Delavar دیاکو/Diako
    رامین/Ramin رامتین/Ramtin رادمان/Radman رادین/Radin رادبه/Radbeh رادفر/Radfar رادان/Radan راد/Rad مهراد/Mehrad مهران/Mehran
    رهام/Roham رستم/Rostam نوید/Navid رضا/Reza متین/Matin روزبه/Rouzbeh نوذر/Nowzar پارمیدا/Parmida رشاد/Rashad رحمان/Rahman
    رحیم/Rahim رسول/Rasoul راشد/Rashed رائف/Raef نیما/Nima زال/Zal زانیار/Zanyar زرتشت/Zartosht زریر/Zarir زبیر/Zobeir
    سام/Sam سامیار/Samyar سامان/Saman سامی/Sami ساسان/Sasan سهراب/Sohrab سورنا/Sorena سیاوش/Siavash سیامک/Siamak سینا/Sina
    سیروان/Sirvan سیروس/Sirous سپهر/Sepehr سپنتا/Sepanta سپند/Sepand سهیل/Soheil سهند/Sahand سروش/Soroush سالار/Salar سجاد/Sajjad
    امید/Omid سعید/Saeed سعادت/Saadat سلیم/Salim سلمان/Salman مرتضی/Morteza مصطفی/Mostafa سراج/Seraj سبحان/Sobhan مهدی/Mahdi
    شایان/Shayan شاهین/Shahin شاهرخ/Shahrokh شهریار/Shahriar شهرام/Shahram شروین/Shervin شیرزاد/Shirzad شاپور/Shapour شهاب/Shahab شایگان/Shayegan
    شاهو/Shaho محسن/Mohsen هیراد/Hirad هومن/Hooman شکیب/Shakeeb شهاب‌الدین/Shahabeddin هادی/Hadi شادمهر/Shadmehr شادان/Shadan شادمان/Shadman
    صابر/Saber صادق/Sadegh صالح/Saleh صدرا/Sadra صفا/Safa صهیب/Soheib طاها/Taha طاهر/Taher مبین/Mobin طوس/Toos
    عارف/Aref عادل/Adel عابد/Abed عباس/Abbas عبدالله/Abdollah عبدالرضا/Abdolreza علی/Ali علیرضا/Alireza علی‌اکبر/Aliakbar علی‌اصغر/Aliasghar
    وحید/Vahid علی‌حسین/Alihossein یوسف/Yousef عمار/Ammar عماد/Emad عمران/Omran عرفان/Erfan عطا/Ata عزیز/Aziz عیسی/Isa
    فربد/Farbod فرزاد/Farzad فرشاد/Farshad فرشید/Farshid فرهاد/Farhad فرامرز/Faramarz فرخ/Farrokh فرداد/Fardad فردین/Fardin کیارش/Kiarash
    فرزان/Farzan فرزام/Farzam فرزین/Farzin فرید/Farid فریدون/Fereydoun فریبرز/Fariborz فرهام/Farham فرهود/Farhood فرنام/Farnam فرهنگ/Farhang
    فرمان/Farman فرزانه/Farzaneh فرنگیس/Farangis فریبا/Fariba فریده/Farideh فریماه/Farimah فرنوش/Farnoosh فرناز/Farnaz فرشته/Fereshteh فریناز/Farinaz
    آبان/Aban آتوسا/Atousa آتنا/Atena آذر/Azar آذرنوش/Azarnoosh آذرمیدخت/Azarmidokht آذین/Azin آوا/Ava آویسا/Avisa آوینا/Avina
    آناهیتا/Anahita آناهید/Anahid آیدا/Aida آیلار/Aylar آیناز/Aynaz آیسان/Aysan آیسل/Aysel آیلین/Aylin آهو/Ahoo آلاله/Alaleh
    آرزو/Arezoo آزاده/Azadeh آزیتا/Azita آفرین/Afarin آرمیتا/Armita شایسته/Shayesteh آسمان/Aseman آسا/Asa آترین/Atrin میترا/Mitra
    الهام/Elham الهه/Elaheh الناز/Elnaz الیکا/Elika الینا/Elina افسانه/Afsaneh افسون/Afsoon افروز/Afrooz انسیه/Ensiyeh انوشه/Anoosheh
    بهار/Bahar بهاره/Bahareh بهاران/Baharan بهارک/Baharak بهارناز/Baharnaz بنفشه/Banafsheh بیتا/Bita بانو/Banoo بهدخت/Behdokht بهنوش/Behnoosh
    پری/Pari پریا/Paria پریسا/Parisa پریوش/Parivash پریناز/Parinaz پریچهر/Parichehr پروانه/Parvaneh پروین/Parvin پرستو/Parastoo پرنیا/Parnia
    پرنیان/Parnian پرگل/Pargol پروا/Parva پرند/Parand پانته‌آ/Pantea پگاه/Pegah پونه/Pooneh مونا/Mona پادینا/Padina پانیا/Pania
    تابان/Taban تابش/Tabesh تابنده/Tabandeh ترانه/Taraneh ترنم/Taranom ترنج/Toranj تارا/Tara تینا/Tina تکتم/Toktam تهمینه/Tahmineh
    ثریا/Soraya ثنا/Sana ثمین/Samin ثمر/Samar جهان‌دخت/Jahandokht جمیله/Jamileh جیران/Jeyran جوانه/Javaneh چکاوک/Chakavak چکامه/Chakameh
    حدیث/Hadis حنانه/Hananeh حنا/Hana حمیرا/Homeyra حورا/Hoora حریر/Harir حوا/Hava حلیمه/Halimeh خاتون/Khatoon خاطره/Khatereh
    خورشید/Khorshid خجسته/Khojasteh خزر/Khazar دلارا/Delara دلارام/Delaram دل‌آویز/Delaviz دلنواز/Delnavaz دلناز/Delnaz دلربا/Delroba دلشاد/Delshad
    دریا/Darya درسا/Dorsa درنا/Dorna مهتاب/Mahtab مهناز/Mahnaz نسیم/Nasim دیبا/Diba دنیا/Donya درخشنده/Derakhshandeh درافشان/Dorafshan
    رها/Raha رزا/Roza رویا/Roya رعنا/Rana رونا/Rona روژان/Rozhan روژین/Rojin روژینا/Rojina رودابه/Roodabeh روناک/Roonak
    روشنک/Roshanak رخشان/Rakhshan رخساره/Rokhsareh ریحانه/Reyhaneh ریما/Rima رزیتا/Rozita مژگان/Mozhgan رامش/Ramesh رکسانا/Roksana نغمه/Naghmeh
    زهره/Zohreh زهرا/Zahra زینب/Zeynab زیبا/Ziba زیور/Zivar زرین/Zarin زرینه/Zarineh زری/Zari نیکا/Nika زلفا/Zolfa
    ژاله/Jaleh ژیلا/Jila ژیوار/Jivar ژینا/Jina نهال/Nahal ژینوس/Jinous ژیکان/Jikan ژیانا/Jiyana ناهید/Nahid نگار/Negar
    سارا/Sara سارینا/Sarina ساغر/Saghar سحر/Sahar نیوشا/Niyoosha سمیرا/Samira سمیه/Somayeh سمانه/Samaneh ندا/Neda نوشین/Nooshin
    ستاره/Setareh ستایش/Setayesh سپیده/Sepideh سپینود/Sepinoud سرو/Sarv سروین/Sarvin سروگل/Sarvgol سلما/Salma سلاله/Solaleh سوده/Soodeh
    سودابه/Soodabeh سوسن/Soosan سونیا/Sonia سوگل/Sogol سوگند/Sogand سها/Soha سهیلا/Soheila سیمین/Simin نیکی/Niki سیمین‌دخت/Simindokht
    شادی/Shadi مستانه/Mastaneh شقایق/Shaghayegh شبنم/Shabnam شباهنگ/Shabahang شهره/Shohreh شهرزاد/Shahrzad شهلا/Shahla شهناز/Shahnaz مهشید/Mahshid
    شیما/Shima شیدا/Sheyda شیرین/Shirin شراره/Sharareh شکوفه/Shokoofeh شکیبا/Shakiba شمیم/Shamim صدیقه/Sedigheh شفق/Shafagh شکیلا/Shakila
    صبا/Saba صدف/Sadaf صفورا/Safoora طلا/Tala طناز/Tannaz طنین/Tanin طوبی/Tooba عاطفه/Atefeh عسل/Asal عطیه/Atiyeh
    غزل/Ghazal غزاله/Ghazaleh غنچه/Ghoncheh فاطمه/Fatemeh فاطیما/Fatima فائزه/Faezeh فرگل/Fargol فروغ/Forough فروزان/Forouzan فیروزه/Firouzeh
    لاله/Laleh لیلا/Leila مریم/Maryam مهسا/Mahsa نازنین/Nazanin نسترن/Nastaran نرگس/Narges نیلوفر/Niloufar یاسمن/Yasaman یلدا/Yalda
  `.trim().split(/\s+/).map(pair=>pair.split('/'));

  const delays=[1300,1050,2100,1150,1450,1000,1650,1100,3000,1200];
  const strides=[1,3,7,9];

  function mix(value){
    value=Math.imul(value^(value>>>16),0x85ebca6b);
    value=Math.imul(value^(value>>>13),0xc2b2ae35);
    return (value^(value>>>16))>>>0;
  }
  function seedFor(opening,now){
    return opening.reduce((key,card)=>mix(key^(card+1)),mix(now));
  }
  // Bordino (2026-12-05): the list holds the men's names first, then the women's (from فرزانه on).
  const firstWoman=names.findIndex(pair=>pair[1]==='Farzaneh');
  function lineup(seed){
    const available=names.slice();
    const portraits=Array.from({length:16},(_,i)=>i);
    const players=Array.from({length:4},(_,seat)=>{
      const key=mix(seed+seat);
      return {avatar:portraits.splice(key%portraits.length,1)[0]};
    });
    // Keep the names already assigned to the other three seats in saved games.
    for(const seat of [1,2,3,0]){
      const key=mix(seed+seat);
      const pair=available.splice(mix(key)%available.length,1)[0];
      // Bordino (2026-12-04): always the Persian spelling (the app's text is Persian).
      players[seat].name=pair[0];
      // Bordino (2026-12-05): a portrait from the app's own avatars (public/bd/avatars, 50 women and
      // 50 men), matching the name, fixed by the table's seed so a saved match keeps the same faces.
      players[seat].gender=names.indexOf(pair)>=firstWoman?'female':'male';
    }
    const used=new Set();
    for(const seat of [1,2,3,0]){
      let n=mix(seed+seat+977)%50;
      while(used.has(players[seat].gender+n))n=(n+1)%50;
      used.add(players[seat].gender+n);
      players[seat].appAvatar=players[seat].gender+'_'+String(n+1).padStart(3,'0');
    }
    return players;
  }
  function moveDelay(seed,plays){
    // Visit all ten slots once per block. The start and coprime stride vary by block.
    const block=mix(seed+Math.floor(plays/delays.length));
    const stride=strides[(block>>>16)%strides.length];
    return delays[(block%delays.length+(plays%delays.length)*stride)%delays.length];
  }
  return {seedFor,lineup,moveDelay};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=HokmPlayers;
