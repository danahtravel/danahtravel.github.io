/* ============================================================
   DANAH TRAVEL — VISA SERVICES
   Path: ./src/assets/js/visa-services-page.js
   ------------------------------------------------------------------
   • Requirements checker: static bilingual GCC / Schengen /
     international visa dataset, filtered by destination + purpose.
   • Consultation form: writes to Firestore `reservation_requests`
     with serviceType: 'visa' (public create allowed by rules).
   ============================================================ */
(function () {
    'use strict';

    /* ---------- i18n ---------- */
    function T(key, fallback) {
        if (typeof window.danahT === 'function') return window.danahT(key, fallback);
        return (fallback !== undefined) ? fallback : key;
    }
    function activeLang() {
        try {
            var stored = localStorage.getItem('danah-lang');
            if (stored === 'ar' || stored === 'en') return stored;
        } catch (_) {}
        return document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en';
    }
    function L(obj) {
        if (obj == null) return '';
        if (typeof obj === 'string') return obj;
        return activeLang() === 'ar' ? (obj.ar || obj.en || '') : (obj.en || obj.ar || '');
    }

    var $ = function (id) { return document.getElementById(id); };
    var esc = function (v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    };

    /* ---------- Visa dataset (content, bilingual inline) ---------- */
    var VISA_DATA = [
        {
            id: 'uae', region: 'gcc',
            name: { en: 'United Arab Emirates', ar: 'الإمارات العربية المتحدة' },
            visaType: { en: 'GCC entry — National ID for GCC citizens, entry permit for residents', ar: 'دخول الخليج — الهوية الوطنية لمواطني الخليج، وتصريح دخول للمقيمين' },
            stay: { en: 'Up to 30 days (renewable)', ar: 'حتى 30 يوماً (قابلة للتمديد)' },
            processing: { en: 'Instant for GCC citizens · 1–3 working days for residents', ar: 'فوري لمواطني الخليج · 1–3 أيام عمل للمقيمين' },
            fee: { en: 'Free for GCC citizens · approx. AED 350 for residents', ar: 'مجاني لمواطني الخليج · نحو 350 درهماً للمقيمين' },
            docs: {
                en: ['Original GCC National ID or passport', 'Recent personal photo', 'Hotel booking or host address', 'Confirmed onward or return ticket', 'UAE residence permit copy (residents only)'],
                ar: ['الهوية الوطنية الخليجية الأصلية أو جواز السفر', 'صورة شخصية حديثة', 'حجز الفندق أو عنوان المضيف', 'تذكرة عودة أو متابعة مؤكدة', 'صورة إقامة الإمارات (للمقيمين فقط)']
            },
            notes: { en: 'GCC nationals enter with their National ID. Residents of other nationalities need an entry permit arranged by our team before departure.', ar: 'يدخل مواطنو الخليج بالهوية الوطنية. أما المقيمون من الجنسيات الأخرى فيحتاجون إلى تصريح دخول يرتّبه فريقنا قبل المغادرة.' }
        },
        {
            id: 'bahrain', region: 'gcc',
            name: { en: 'Bahrain', ar: 'البحرين' },
            visaType: { en: 'GCC entry — National ID for GCC citizens, e-visa for residents', ar: 'دخول الخليج — الهوية الوطنية لمواطني الخليج، وتأشيرة إلكترونية للمقيمين' },
            stay: { en: 'Up to 14–30 days', ar: 'حتى 14–30 يوماً' },
            processing: { en: 'Instant for GCC citizens · 1–3 working days for e-visa', ar: 'فوري لمواطني الخليج · 1–3 أيام عمل للتأشيرة الإلكترونية' },
            fee: { en: 'Free for GCC citizens · approx. BHD 15 for e-visa', ar: 'مجاني لمواطني الخليج · نحو 15 ديناراً بحرينياً للتأشيرة الإلكترونية' },
            docs: {
                en: ['GCC National ID or passport', 'Personal photo', 'Hotel booking or host details', 'Onward or return ticket'],
                ar: ['الهوية الوطنية الخليجية أو جواز السفر', 'صورة شخصية', 'حجز الفندق أو بيانات المضيف', 'تذكرة متابعة أو عودة']
            },
            notes: { en: 'Entry through King Fahd Causeway or Bahrain International Airport. Our desk can prepare resident e-visas within 48 hours.', ar: 'الدخول عبر جسر الملك فهد أو مطار البحرين الدولي. يمكن لمكتبنا تجهيز التأشيرة الإلكترونية للمقيمين خلال 48 ساعة.' }
        },
        {
            id: 'kuwait', region: 'gcc',
            name: { en: 'Kuwait', ar: 'الكويت' },
            visaType: { en: 'GCC entry — National ID for GCC citizens, visit visa for residents', ar: 'دخول الخليج — الهوية الوطنية لمواطني الخليج، وتأشيرة زيارة للمقيمين' },
            stay: { en: 'Up to 30 days', ar: 'حتى 30 يوماً' },
            processing: { en: 'Instant for GCC citizens · 2–5 working days for residents', ar: 'فوري لمواطني الخليج · 2–5 أيام عمل للمقيمين' },
            fee: { en: 'Free for GCC citizens · approx. KWD 3 for residents', ar: 'مجاني لمواطني الخليج · نحو 3 دنانير كويتية للمقيمين' },
            docs: {
                en: ['GCC National ID or passport', 'Personal photo', 'Hotel booking or host address', 'Valid residence permit (residents only)', 'Onward or return ticket'],
                ar: ['الهوية الوطنية الخليجية أو جواز السفر', 'صورة شخصية', 'حجز الفندق أو عنوان المضيف', 'إقامة سارية (للمقيمين فقط)', 'تذكرة متابعة أو عودة']
            },
            notes: { en: 'GCC citizens travel with their National ID. Residents should apply at least one week before travel.', ar: 'يسافر مواطنو الخليج بهويتهم الوطنية. على المقيمين التقديم قبل أسبوع من السفر على الأقل.' }
        },
        {
            id: 'oman', region: 'gcc',
            name: { en: 'Oman', ar: 'عُمان' },
            visaType: { en: 'GCC entry — National ID for GCC citizens, tourist e-visa for residents', ar: 'دخول الخليج — الهوية الوطنية لمواطني الخليج، وتأشيرة سياحية إلكترونية للمقيمين' },
            stay: { en: 'Up to 14–30 days', ar: 'حتى 14–30 يوماً' },
            processing: { en: 'Instant for GCC citizens · 1–3 working days for e-visa', ar: 'فوري لمواطني الخليج · 1–3 أيام عمل للتأشيرة الإلكترونية' },
            fee: { en: 'Free for GCC citizens · approx. OMR 20 for e-visa', ar: 'مجاني لمواطني الخليج · نحو 20 ريالاً عُمانياً للتأشيرة الإلكترونية' },
            docs: {
                en: ['GCC National ID or passport', 'Personal photo', 'Hotel booking or host address', 'Valid residence permit (residents only)', 'Onward or return ticket'],
                ar: ['الهوية الوطنية الخليجية أو جواز السفر', 'صورة شخصية', 'حجز الفندق أو عنوان المضيف', 'إقامة سارية (للمقيمين فقط)', 'تذكرة متابعة أو عودة']
            },
            notes: { en: 'Musandam and Salalah routes are popular by road; carry your original ID and vehicle registration if driving.', ar: 'مسندم وصلالة من أشهر الوجهات البرية؛ احمل هويتك الأصلية واستمارة المركبة عند القيادة.' }
        },
        {
            id: 'qatar', region: 'gcc',
            name: { en: 'Qatar', ar: 'قطر' },
            visaType: { en: 'GCC entry — National ID for GCC citizens, Hayya visitor visa for residents', ar: 'دخول الخليج — الهوية الوطنية لمواطني الخليج، وتأشيرة حيّاكم للزوار المقيمين' },
            stay: { en: 'Up to 30 days', ar: 'حتى 30 يوماً' },
            processing: { en: 'Instant for GCC citizens · 3–7 working days for residents', ar: 'فوري لمواطني الخليج · 3–7 أيام عمل للمقيمين' },
            fee: { en: 'Free for GCC citizens · approx. QAR 100 for residents', ar: 'مجاني لمواطني الخليج · نحو 100 ريال قطري للمقيمين' },
            docs: {
                en: ['GCC National ID or passport', 'Personal photo', 'Hotel booking or host address', 'Valid residence permit (residents only)', 'Onward or return ticket'],
                ar: ['الهوية الوطنية الخليجية أو جواز السفر', 'صورة شخصية', 'حجز الفندق أو عنوان المضيف', 'إقامة سارية (للمقيمين فقط)', 'تذكرة متابعة أو عودة']
            },
            notes: { en: 'Residents should submit their Hayya application through our desk at least one week before departure.', ar: 'على المقيمين تقديم طلب حيّاكم عبر مكتبنا قبل المغادرة بأسبوع على الأقل.' }
        },
        {
            id: 'schengen', region: 'schengen',
            name: { en: 'Schengen Area (29 European countries)', ar: 'منطقة شنغن (29 دولة أوروبية)' },
            visaType: { en: 'Short-stay Schengen Type C visa', ar: 'تأشيرة شنغن قصيرة الإقامة من النوع C' },
            stay: { en: 'Up to 90 days within any 180 days', ar: 'حتى 90 يوماً خلال كل 180 يوماً' },
            processing: { en: 'Typically 15 calendar days (can extend to 45)', ar: 'عادةً 15 يوماً تقويمياً (قد تمتد إلى 45)' },
            fee: { en: '€90 adults · €45 children aged 6–12', ar: '90 يورو للبالغين · 45 يورو للأطفال من 6 إلى 12 سنة' },
            docs: {
                en: ['Passport valid 3+ months beyond return', 'Two recent biometric photos', 'Travel insurance covering €30,000', 'Flight and hotel bookings / itinerary', 'Bank statements for the last 3–6 months', 'Employment or student letter', 'Iqama / residence permit (non-Saudis)'],
                ar: ['جواز سفر ساري لمدة 3 أشهر على الأقل بعد العودة', 'صورتان حديثتان بالمواصفات البيومترية', 'تأمين سفر بتغطية 30,000 يورو', 'حجوزات الطيران والفندق / برنامج الرحلة', 'كشوف بنكية لآخر 3–6 أشهر', 'خطاب تعريف من جهة العمل أو الجامعة', 'الإقامة (لغير السعوديين)']
            },
            notes: { en: 'Apply through the consulate of your main destination or the first point of entry. Biometrics are required in person; Danah prepares the full file and books the appointment.', ar: 'قدّم عبر قنصلية وجهتك الرئيسية أو أول نقطة دخول. البصمات مطلوبة حضورياً؛ وتجهّز دانة الملف كاملاً وتحجز الموعد.' }
        },
        {
            id: 'uk', region: 'intl',
            name: { en: 'United Kingdom', ar: 'المملكة المتحدة' },
            visaType: { en: 'Standard Visitor visa', ar: 'تأشيرة الزيارة القياسية' },
            stay: { en: 'Up to 6 months', ar: 'حتى 6 أشهر' },
            processing: { en: 'Typically around 3 weeks', ar: 'عادةً حوالي 3 أسابيع' },
            fee: { en: 'Approx. £127', ar: 'نحو 127 جنيهاً إسترلينياً' },
            docs: {
                en: ['Passport valid for the whole trip', 'Online application (UKVI) and biometrics appointment', 'Bank statements for the last 6 months', 'Employment or business ownership letter', 'Accommodation and travel itinerary', 'Previous passports / travel history'],
                ar: ['جواز سفر ساري لكامل الرحلة', 'الطلب الإلكتروني (UKVI) وموعد البصمات', 'كشوف بنكية لآخر 6 أشهر', 'خطاب من جهة العمل أو سجل تجاري', 'الإقامة وبرنامج الرحلة', 'الجوازات السابقة / تاريخ السفر']
            },
            notes: { en: 'UKVI decides after reviewing your evidence; some applicants are invited to an interview. Our team completes the online form and checks the supporting file before submission.', ar: 'تقرر دائرة الهجرة البريطانية بعد مراجعة المستندات، وقد يُدعى بعض المتقدمين لمقابلة. يكمل فريقنا النموذج الإلكتروني ويراجع الملف قبل التقديم.' }
        },
        {
            id: 'usa', region: 'intl',
            name: { en: 'United States', ar: 'الولايات المتحدة الأمريكية' },
            visaType: { en: 'B1/B2 visitor visa', ar: 'تأشيرة الزيارة B1/B2' },
            stay: { en: 'Up to 6 months per entry (decided by CBP officer)', ar: 'حتى 6 أشهر لكل دخول (بقرار ضابط الجوازات)' },
            processing: { en: 'Interview appointment — often 4–12 weeks', ar: 'موعد مقابلة — غالباً 4–12 أسبوعاً' },
            fee: { en: 'Approx. USD 185', ar: 'نحو 185 دولاراً أمريكياً' },
            docs: {
                en: ['DS-160 confirmation page', 'Passport and recent photo', 'Visa fee payment receipt', 'Interview appointment letter', 'Financial proof and employment letter', 'Evidence of ties to Saudi Arabia / previous visas'],
                ar: ['صفحة تأكيد DS-160', 'جواز السفر وصورة حديثة', 'إيصال سداد رسوم التأشيرة', 'خطاب موعد المقابلة', 'إثبات مالي وخطاب من جهة العمل', 'إثبات الارتباط بالمملكة / التأشيرات السابقة']
            },
            notes: { en: 'An embassy interview is mandatory for most applicants. Danah supports the DS-160 form, fee payment and interview preparation; the interview is conducted by the consular officer.', ar: 'المقابلة في السفارة إلزامية لمعظم المتقدمين. تدعم دانة تعبئة نموذج DS-160 وسداد الرسوم والتحضير للمقابلة، وتُجرى المقابلة مع الموظف القنصلي.' }
        },
        {
            id: 'canada', region: 'intl',
            name: { en: 'Canada', ar: 'كندا' },
            visaType: { en: 'Temporary Resident Visa (Visitor)', ar: 'تأشيرة الإقامة المؤقتة (زائر)' },
            stay: { en: 'Up to 6 months', ar: 'حتى 6 أشهر' },
            processing: { en: 'Typically 3–8 weeks', ar: 'عادةً 3–8 أسابيع' },
            fee: { en: 'CAD 100 (+ CAD 85 biometrics)', ar: '100 دولار كندي (+ 85 دولار كندي للبصمات)' },
            docs: {
                en: ['Passport', 'Online IRCC application', 'Proof of funds and bank statements', 'Employment or study letter', 'Travel itinerary', 'Digital photo meeting IRCC specs'],
                ar: ['جواز السفر', 'الطلب الإلكتروني عبر IRCC', 'إثبات مالي وكشوف بنكية', 'خطاب من جهة العمل أو الدراسة', 'برنامج الرحلة', 'صورة رقمية بالمواصفات المطلوبة']
            },
            notes: { en: 'Applications are filed online and biometrics are collected in Riyadh or Jeddah. We prepare the invitation, financial and purpose-of-travel letters.', ar: 'تُقدَّم الطلبات إلكترونياً وتُجمع البصمات في الرياض أو جدة. نجهّز خطاب الدعوة والإثبات المالي وبيان الغرض من السفر.' }
        },
        {
            id: 'australia', region: 'intl',
            name: { en: 'Australia', ar: 'أستراليا' },
            visaType: { en: 'Visitor visa (subclass 600)', ar: 'تأشيرة الزائر (الفئة الفرعية 600)' },
            stay: { en: 'Up to 3 months per entry (typical)', ar: 'حتى 3 أشهر لكل دخول (عادةً)' },
            processing: { en: 'Typically 2–4 weeks', ar: 'عادةً 2–4 أسابيع' },
            fee: { en: 'Approx. AUD 195', ar: 'نحو 195 دولاراً أسترالياً' },
            docs: {
                en: ['Passport', 'ImmiAccount online application', 'Proof of funds', 'Employment letter', 'Travel itinerary and accommodation', 'Health declaration if requested'],
                ar: ['جواز السفر', 'الطلب الإلكتروني عبر ImmiAccount', 'إثبات مالي', 'خطاب من جهة العمل', 'برنامج الرحلة والإقامة', 'إقرار صحي عند الطلب']
            },
            notes: { en: 'Australia uses a fully online visa process. We prepare the application and supporting documents; the decision is issued electronically.', ar: 'تعتمد أستراليا إجراءً إلكترونياً بالكامل. نجهّز الطلب والمستندات الداعمة وتُصدر القرار إلكترونياً.' }
        },
        {
            id: 'japan', region: 'intl',
            name: { en: 'Japan', ar: 'اليابان' },
            visaType: { en: 'Temporary Visitor visa', ar: 'تأشيرة الزائر المؤقت' },
            stay: { en: 'Up to 90 days', ar: 'حتى 90 يوماً' },
            processing: { en: '5–10 working days', ar: '5–10 أيام عمل' },
            fee: { en: 'Approx. JPY 3,000', ar: 'نحو 3,000 ين ياباني' },
            docs: {
                en: ['Passport', 'Visa application form', 'Recent photo', 'Flight itinerary', 'Hotel booking', 'Bank statement', 'Employment letter'],
                ar: ['جواز السفر', 'نموذج طلب التأشيرة', 'صورة حديثة', 'برنامج الرحلات', 'حجز الفندق', 'كشف حساب بنكي', 'خطاب من جهة العمل']
            },
            notes: { en: 'Applications are usually submitted through the embassy or an authorised agency. Our visa desk assembles the complete file in the required order.', ar: 'تُقدَّم الطلبات عادةً عبر السفارة أو وكالة معتمدة. يجهّز مكتب التأشيرات لدينا الملف كاملاً بالترتيب المطلوب.' }
        },
        {
            id: 'turkey', region: 'intl',
            name: { en: 'Türkiye', ar: 'تركيا' },
            visaType: { en: 'Short-term tourist visa, or e-Visa if eligible', ar: 'تأشيرة سياحية قصيرة الأمد، أو تأشيرة إلكترونية إن كان مؤهلاً' },
            stay: { en: 'Up to 30–90 days depending on nationality', ar: 'حتى 30–90 يوماً حسب الجنسية' },
            processing: { en: '1–3 weeks at embassy · minutes for e-Visa', ar: '1–3 أسابيع في السفارة · دقائق للتأشيرة الإلكترونية' },
            fee: { en: 'From approx. USD 50', ar: 'من نحو 50 دولاراً أمريكياً' },
            docs: {
                en: ['Passport valid 6+ months', 'Application form', 'Recent photo', 'Hotel reservation and flight itinerary', 'Bank statement', 'Travel insurance'],
                ar: ['جواز سفر ساري 6 أشهر على الأقل', 'نموذج الطلب', 'صورة حديثة', 'حجز الفندق وبرنامج الطيران', 'كشف حساب بنكي', 'تأمين سفر']
            },
            notes: { en: 'Saudi and GCC citizens may qualify for the Turkish e-Visa. We confirm eligibility first and handle the full application if an embassy visa is required.', ar: 'قد يستحق مواطنو السعودية والخليج التأشيرة الإلكترونية التركية. نتحقق من الأهلية أولاً ونتولى الطلب كاملاً إذا استُلمت تأشيرة السفارة.' }
        }
    ];

    var PURPOSE_DOCS = {
        business: { en: 'Invitation letter from the host company or conference', ar: 'خطاب دعوة من الشركة أو المؤتمر المستضيف' },
        study: { en: 'Acceptance letter from the educational institution', ar: 'خطاب القبول من المؤسسة التعليمية' },
        transit: { en: 'Onward ticket and visa for the final destination', ar: 'تذكرة المتابعة وتأشيرة الوجهة النهائية' }
    };
    var PURPOSE_KEYS = {
        tourism: ['visasvc.purpose.tourism', 'Tourism'],
        business: ['visasvc.purpose.business', 'Business'],
        transit: ['visasvc.purpose.transit', 'Transit'],
        study: ['visasvc.purpose.study', 'Study']
    };
    var REGION_KEYS = {
        gcc: ['visasvc.checker.region.gcc', 'GCC'],
        schengen: ['visasvc.checker.region.schengen', 'Schengen Area'],
        intl: ['visasvc.checker.region.international', 'International']
    };

    /* ---------- DOM ---------- */
    var countrySel = $('visa-country');
    var purposeSel = $('visa-purpose');
    var resultEmpty = $('visa-result-empty');
    var resultBox = $('visa-result');
    var resultRegion = $('visa-result-region');
    var resultCountry = $('visa-result-country');
    var resultPurpose = $('visa-result-purpose');
    var resultVisaType = $('visa-result-visa-type');
    var resultStay = $('visa-result-stay');
    var resultProcessing = $('visa-result-processing');
    var resultFee = $('visa-result-fee');
    var resultDocs = $('visa-result-docs');
    var resultNotes = $('visa-result-notes');
    var applyBtn = $('visa-apply-btn');
    var checkerForm = $('visa-checker-form');
    var consultForm = $('visa-form');
    var formMsg = $('visa-form-msg');
    var submitBtn = $('visa-submit');
    var submitLabel = $('visa-submit-label');

    var lastEntry = null;

    function findEntry(id) {
        for (var i = 0; i < VISA_DATA.length; i++) {
            if (VISA_DATA[i].id === id) return VISA_DATA[i];
        }
        return null;
    }

    function populateCountries() {
        if (!countrySel) return;
        var current = countrySel.value;
        // Remove previously generated optgroups, keep the placeholder option.
        Array.prototype.slice.call(countrySel.querySelectorAll('optgroup')).forEach(function (g) {
            g.remove();
        });

        ['gcc', 'schengen', 'intl'].forEach(function (region) {
            var entries = VISA_DATA.filter(function (e) { return e.region === region; });
            if (!entries.length) return;
            var og = document.createElement('optgroup');
            og.label = T(REGION_KEYS[region][0], REGION_KEYS[region][1]);
            entries.forEach(function (entry) {
                var opt = document.createElement('option');
                opt.value = entry.id;
                opt.textContent = L(entry.name);
                og.appendChild(opt);
            });
            countrySel.appendChild(og);
        });

        if (current && findEntry(current)) countrySel.value = current;
    }

    function purposeLabel(purpose) {
        var p = PURPOSE_KEYS[purpose] || PURPOSE_KEYS.tourism;
        return T(p[0], p[1]);
    }

    function resolveEntry(entry, purpose) {
        var docs = (entry.docs[activeLang()] || entry.docs.en || []).slice();
        var visaType = L(entry.visaType);
        var stay = L(entry.stay);
        var processing = L(entry.processing);
        var notes = L(entry.notes);

        if (purpose === 'business') {
            docs.push(L(PURPOSE_DOCS.business));
            notes += ' ' + T('visasvc.purposeNote.business', 'Business applicants should add an invitation letter from the host company.');
        } else if (purpose === 'study') {
            docs.push(L(PURPOSE_DOCS.study));
            processing = L({ en: '4–8 weeks', ar: '4–8 أسابيع' });
            notes += ' ' + T('visasvc.purposeNote.study', 'Student applications require an acceptance letter and proof of tuition funding.');
        } else if (purpose === 'transit') {
            stay = L({ en: 'Up to 96 hours (transit)', ar: 'حتى 96 ساعة (عبور)' });
            processing = L({ en: '3–7 working days', ar: '3–7 أيام عمل' });
            docs.push(L(PURPOSE_DOCS.transit));
            notes += ' ' + T('visasvc.purposeNote.transit', 'Transit visas require a confirmed onward ticket and the visa for your final destination.');
        }

        return {
            visaType: visaType,
            stay: stay,
            processing: processing,
            fee: L(entry.fee),
            docs: docs,
            notes: notes
        };
    }

    function renderResult() {
        if (!resultBox) return;
        var id = countrySel ? countrySel.value : '';
        var purpose = purposeSel ? purposeSel.value : 'tourism';
        var entry = findEntry(id);

        if (!entry) {
            lastEntry = null;
            if (resultEmpty) resultEmpty.style.display = '';
            resultBox.style.display = 'none';
            return;
        }
        lastEntry = entry;

        var resolved = resolveEntry(entry, purpose);
        var regionInfo = REGION_KEYS[entry.region] || REGION_KEYS.intl;

        if (resultRegion) resultRegion.textContent = T(regionInfo[0], regionInfo[1]);
        if (resultCountry) resultCountry.textContent = L(entry.name);
        if (resultPurpose) {
            resultPurpose.textContent = T('visasvc.result.purpose', 'Purpose') + ': ' + purposeLabel(purpose);
        }
        if (resultVisaType) resultVisaType.textContent = resolved.visaType;
        if (resultStay) resultStay.textContent = resolved.stay;
        if (resultProcessing) resultProcessing.textContent = resolved.processing;
        if (resultFee) resultFee.textContent = resolved.fee;
        if (resultNotes) resultNotes.textContent = resolved.notes;

        if (resultDocs) {
            resultDocs.innerHTML = resolved.docs.map(function (doc) {
                return '<li><i class="fas fa-circle-check" aria-hidden="true"></i><span>' + esc(doc) + '</span></li>';
            }).join('');
        }

        if (resultEmpty) resultEmpty.style.display = 'none';
        resultBox.style.display = 'block';
    }

    /* ---------- Checker wiring ---------- */
    populateCountries();
    renderResult();

    if (checkerForm) {
        checkerForm.addEventListener('submit', function (event) {
            event.preventDefault();
            renderResult();
            if (countrySel && countrySel.value) {
                try { resultBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {}
            }
        });
    }
    if (countrySel) countrySel.addEventListener('change', renderResult);
    if (purposeSel) purposeSel.addEventListener('change', renderResult);

    if (applyBtn) {
        applyBtn.addEventListener('click', function () {
            if (!lastEntry) return;
            var purpose = purposeSel ? purposeSel.value : 'tourism';
            var destInput = $('visa-destination');
            var typeInput = $('visa-visa-type');
            if (destInput) destInput.value = L(lastEntry.name);
            if (typeInput) {
                typeInput.value = L(lastEntry.visaType) + ' — ' + purposeLabel(purpose);
            }
            var target = $('visa-consultation');
            if (target) {
                try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (_) {}
            }
            var nameInput = $('visa-full-name');
            if (nameInput) {
                setTimeout(function () { try { nameInput.focus({ preventScroll: true }); } catch (_) {} }, 350);
            }
        });
    }

    /* ---------- Form helpers ---------- */
    function showMsg(text, kind) {
        if (!formMsg) return;
        formMsg.textContent = text;
        formMsg.className = 'form-msg mt-3 ' + (kind === 'ok' ? 'ok' : 'bad');
        formMsg.style.display = 'block';
    }
    function hideMsg() {
        if (formMsg) formMsg.style.display = 'none';
    }
    function setBusy(busy) {
        if (submitBtn) {
            submitBtn.disabled = busy;
            submitBtn.setAttribute('aria-busy', busy ? 'true' : 'false');
        }
        if (submitLabel) {
            submitLabel.setAttribute('data-i18n', busy ? 'visasvc.form.processing' : 'visasvc.form.submit');
            submitLabel.textContent = busy
                ? T('visasvc.form.processing', 'Sending your request…')
                : T('visasvc.form.submit', 'Request visa consultation');
        }
    }

    function waitForBridge(timeoutMs) {
        return new Promise(function (resolve) {
            var startedAt = Date.now();
            (function poll() {
                if (window.DanahFirebase && window.DanahFirebase.db) return resolve(window.DanahFirebase);
                if (Date.now() - startedAt > timeoutMs) return resolve(null);
                setTimeout(poll, 80);
            })();
        });
    }

    async function submitConsultation(event) {
        event.preventDefault();
        hideMsg();

        var fullName = ($('visa-full-name') ? $('visa-full-name').value : '').trim();
        var phone = ($('visa-phone') ? $('visa-phone').value : '').trim();
        var email = ($('visa-email') ? $('visa-email').value : '').trim();
        var nationality = ($('visa-nationality') ? $('visa-nationality').value : '').trim();
        var destination = ($('visa-destination') ? $('visa-destination').value : '').trim();
        var visaType = ($('visa-visa-type') ? $('visa-visa-type').value : '').trim();
        var travelDate = ($('visa-travel-date') ? $('visa-travel-date').value : '').trim();
        var travellers = ($('visa-travellers') ? $('visa-travellers').value : '1');
        var notes = ($('visa-notes') ? $('visa-notes').value : '').trim();

        if (!fullName || !phone || !email || !destination) {
            showMsg(T('visasvc.form.err.required', 'Please complete your name, phone, email and destination.'), 'bad');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showMsg(T('visasvc.form.err.email', 'Please enter a valid email address.'), 'bad');
            return;
        }

        setBusy(true);
        try {
            var bridge = await waitForBridge(8000);
            if (!bridge || !bridge.db) throw new Error('services_unavailable');
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var user = (bridge.auth && bridge.auth.currentUser) ? bridge.auth.currentUser : null;

            await mod.addDoc(mod.collection(bridge.db, 'reservation_requests'), {
                uid: user ? user.uid : null,
                serviceType: 'visa',
                type: 'visa',
                status: 'new',
                fullName: fullName,
                phone: phone,
                email: email,
                nationality: nationality || null,
                destination: destination,
                destinationEn: lastEntry ? lastEntry.name.en : destination,
                visaType: visaType || null,
                travelDate: travelDate || null,
                travellers: travellers,
                packageType: 'Visa Only',
                notes: notes,
                source: 'visa_services_page',
                createdAt: mod.serverTimestamp()
            });

            showMsg(T('visasvc.form.success', 'Your visa consultation request has been received. A Danah visa specialist will contact you within 24 hours.'), 'ok');
            if (consultForm) consultForm.reset();
        } catch (error) {
            console.error('[VisaServices] submission failed:', error);
            var code = error && error.code;
            var message = '';
            if (error && error.message === 'services_unavailable') {
                message = T('visasvc.form.err.services', 'The visa desk is temporarily unavailable. Please try again shortly.');
            } else if (code === 'permission-denied') {
                message = T('visasvc.form.err.denied', 'Your request could not be submitted. Please contact support.');
            } else {
                message = T('visasvc.form.err.generic', 'Something went wrong. Please try again.');
            }
            showMsg(message, 'bad');
        } finally {
            setBusy(false);
        }
    }

    if (consultForm) consultForm.addEventListener('submit', submitConsultation);

    /* ---------- Language switch ---------- */
    window.addEventListener('danah-lang-change', function () {
        populateCountries();
        if (countrySel && countrySel.value) renderResult();
        if (submitBtn && !submitBtn.disabled && submitLabel) {
            submitLabel.textContent = T('visasvc.form.submit', 'Request visa consultation');
        }
    });
})();
