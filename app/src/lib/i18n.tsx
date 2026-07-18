import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type Lang = "en" | "ar";

const en = {
  appName: "Dawa",
  "tab.today": "Today",
  "tab.calendar": "Calendar",
  "tab.meds": "Meds",
  "tab.scan": "Scan",
  "tab.chat": "AI Advisor",
  "tab.settings": "Settings",
  "calendar.prevWeek": "Previous week",
  "calendar.nextWeek": "Next week",
  "calendar.prevMonth": "Previous month",
  "calendar.nextMonth": "Next month",
  "calendar.expand": "Show the whole month",
  "calendar.collapse": "Show one week",
  "calendar.todayHeading": "Today",
  "calendar.emptyDay": "No doses on this day",
  "calendar.scheduled": "Scheduled",
  "calendar.scheduledCount": "{n} doses scheduled",
  "calendar.doneCount": "{n} done — tap to see",
  "tab.history": "History",
  "title.today": "Today",
  "title.scan": "Scan a prescription",
  "title.meds": "My medications",
  "title.history": "History",
  "title.chat": "Dawa AI Advisor",
  "title.settings": "Settings",
  "common.tryAgain": "Try again",
  "common.save": "Save",
  "common.cancel": "Cancel",

  "today.emptyTitle": "No medications yet",
  "today.emptyBody": "Scan your first prescription to get started",
  "today.progress": "Today's progress",
  "today.allDoneTitle": "All done for today! 🎉",
  "today.allDoneBody": "Every dose taken. Well done!",
  "today.oneToGo": "1 dose to go",
  "today.manyToGo": "{n} doses to go",
  "today.tookIt": "✓ Took it",
  "today.skip": "Skip",
  "today.taken": "Taken",
  "today.takenAt": "Taken at {time}",
  "today.skipped": "Skipped",
  "today.missed": "Missed",
  "today.appointment": "Clinic appointment — given by professionals",
  "today.loadError": "Couldn't load today's doses.",
  "today.ringLabel": "{pct}% of today's doses taken — {taken} of {total}",
  "today.ringTaken": "{taken}/{total} taken",
  "today.saveError": "Couldn't save — check your connection",

  "scan.hint": "Fit the whole prescription in the frame, good lighting.",
  "scan.takePhoto": "Take a photo",
  "scan.gallery": "Choose from gallery",
  "scan.retake": "Retake",
  "scan.usePhoto": "Use this photo",
  "scan.reading": "Reading…",
  "scan.previewAlt": "Preview of your prescription photo",
  "scan.uploadError": "We couldn't read your photo. Please try again.",

  "processing.title": "Reading your prescription…",
  "processing.step1": "Reading the document",
  "processing.step2": "Identifying medications",
  "processing.step3": "Checking the drug database",
  "processing.errorTitle": "Something went wrong",
  "processing.errorFallback": "We lost the scan result. Please take the photo again.",

  "review.title": "Here's what I found — please verify",
  "review.warningsTitle": "Please double-check with your pharmacist",
  "review.back": "Back to Today",
  "review.comments": "Comments",
  "review.photoView": "View prescription photo",
  "review.photoUnavailable": "Prescription photo unavailable",
  "review.photoAlt": "Your prescription",
  "review.photoClose": "Close photo",
  "badge.verified": "Verified against drug database",
  "badge.confirm": "Please confirm",
  "badge.unreadable": "Couldn't read this clearly",
  "badge.clinic": "Clinic treatment — administered by professionals",
  "review.reviewed": "Reviewed",
  "review.unknownMed": "Unknown medication",
  "review.youWrote": "you wrote: “{raw}”",
  "review.editName": "Edit name of {name}",
  "review.saveName": "Save name",
  "review.medNameLabel": "Medication name",
  "review.freqLabel": "How many times a day?",
  "review.whenLabel": "When?",
  "review.durationLabel": "For how long?",
  "review.pharmacistHint": "Not sure? Ask your pharmacist before setting a schedule.",
  "review.confirmCard": "This is correct — Confirm",
  "review.doctorNote": "Your doctor wrote",
  "review.appointment": "Appointment reminder",
  "review.date": "Date",
  "review.time": "Time",
  "review.reminderSaved": "Reminder saved",
  "combo.label": "Search the drug database to identify this medication",
  "combo.placeholder": "Type a medication name…",
  "combo.noMatches": "No matches — try another spelling",
  "combo.selected": "Selected: {name}",
  "review.safety":
    "Dawa organizes what your doctor prescribed. It never provides medical advice. Verify with your pharmacist.",
  "review.confirmBuild": "Confirm & build my schedule",
  "review.toReviewSuffix": " ({n} to review)",
  "review.needsYou": "Please check these {n}",
  "review.settledCount": "{n} more already verified — tap to see",
  "review.building": "Building your schedule…",
  "review.successToast": "Schedule ready — {n} doses added to Today",
  "review.clinicToast": "Appointment saved — clinic treatments are given at the clinic, never as daily doses",
  "review.cabinetToast": "Saved — no reminders until you set a schedule",
  "review.loadError": "Couldn't load this prescription.",
  "review.saveError": "Couldn't save your change — please retry",
  "review.confirmError": "Couldn't build your schedule — please try again",

  "chips.perDay": "{n}× / day",
  "chips.morning": "Morning",
  "chips.evening": "Evening",
  "chips.morningEvening": "Morning + evening",
  "chips.withMeals": "With meals",
  "chips.beforeMeals": "Before meals",
  "chips.afterMeals": "After meals",
  "chips.days": "{n} days",
  "chips.ongoing": "Ongoing",

  "meds.emptyTitle": "No active medications",
  "meds.emptyBody": "Scan a prescription and confirm it to see your medications here.",
  "meds.loadError": "Couldn't load your medications.",
  "meds.pastTitle": "Past prescriptions",
  "meds.historyTitle": "History",
  "meds.courseDone": "Course finished",
  "meds.cabinetTitle": "Medicine cabinet",
  "meds.inCabinet": "In your cabinet — no schedule",
  "review.boxQuestion": "Are you taking this now, or saving it for later?",
  "review.takingNow": "I'm taking it — set times",
  "review.toCabinet": "Save to my cabinet",
  "review.inCabinet": "Saved to your cabinet — no reminders until you set a schedule.",
  "meds.viewPrescription": "See the prescription",
  "meds.notSet": "Dosing not set",
  "meds.timesDaily": "{n}× daily",
  "meds.clinic": "Administered at the clinic",

  "history.emptyTitle": "No prescriptions yet",
  "history.emptyBody": "Your scanned prescriptions will show up here.",
  "history.loadError": "Couldn't load your history.",
  "history.prescription": "Prescription",
  "history.oneMed": "1 medication",
  "history.manyMeds": "{n} medications",
  "history.unknownDate": "Unknown date",

  "settings.appearance": "Appearance",
  "settings.light": "Light",
  "settings.dark": "Dark",
  "settings.language": "Language",
  "settings.reminders": "Dose reminders",
  "settings.remindersHint": "Choose where you want to receive reminders when a dose is due.",
  "settings.channelApp": "In-app notifications",
  "settings.channelWhatsapp": "WhatsApp",
  "settings.whatsappNumber": "WhatsApp number",
  "settings.whatsappPlaceholder": "+966 5X XXX XXXX",
  "settings.whatsappHint": "Reminders will be sent to this number on WhatsApp.",
  "settings.saved": "Settings saved",
  "settings.saveError": "Couldn't save settings — try again",
  "settings.testReminder": "Send a test reminder",
  "settings.testSent": "Test reminder sent ✓",
  "settings.notifBlocked": "Notifications are blocked — allow them in your browser settings",
  "settings.notifUnsupported": "This browser doesn't support notifications",
  "settings.testBody": "It's time for PLAVIX 75mg — 1 tablet.",
  "settings.about": "About",
  "settings.aboutText":
    "Dawa reads handwritten prescriptions, verifies them against the official drug database, and keeps your dosing on track.",
  "settings.open": "Open settings",

  "chat.welcome":
    "Hi! I'm your Dawa assistant. Ask me about your medications, change a schedule, or add one your doctor prescribed — like “I'll take Augmentin 8 am and 8 pm for 7 days”.",
  "chat.placeholder": "Ask about your meds…",
  "chat.send": "Send",
  "chat.disclaimer": "The assistant organizes your schedule. It never gives medical advice.",
  "chat.confirmChange": "Confirm change",
  "chat.applied": "Done — I've updated it.",
  "chat.addApplied": "Added ✓ — {n} reminders are on your calendar. You'll find them on Today.",
  "chat.cancelled": "Okay, I won't change anything.",
  "chat.error": "The assistant is unavailable right now — please try again.",
  "chat.thinking": "Assistant is typing",
};

export type TKey = keyof typeof en;

const ar: Record<TKey, string> = {
  appName: "دواء",
  "tab.today": "اليوم",
  "tab.calendar": "التقويم",
  "tab.meds": "أدويتي",
  "tab.scan": "مسح",
  "tab.chat": "المستشار",
  "tab.settings": "الإعدادات",
  "calendar.prevWeek": "الأسبوع السابق",
  "calendar.nextWeek": "الأسبوع التالي",
  "calendar.prevMonth": "الشهر السابق",
  "calendar.nextMonth": "الشهر التالي",
  "calendar.expand": "عرض الشهر كاملًا",
  "calendar.collapse": "عرض أسبوع واحد",
  "calendar.todayHeading": "اليوم",
  "calendar.emptyDay": "لا توجد جرعات في هذا اليوم",
  "calendar.scheduled": "مجدول",
  "calendar.scheduledCount": "{n} جرعات مجدولة",
  "calendar.doneCount": "{n} تم إنجازها — اضغط للعرض",
  "tab.history": "السجل",
  "title.today": "اليوم",
  "title.scan": "مسح وصفة طبية",
  "title.meds": "أدويتي",
  "title.history": "السجل",
  "title.chat": "مستشار دواء الذكي",
  "title.settings": "الإعدادات",
  "common.tryAgain": "حاول مرة أخرى",
  "common.save": "حفظ",
  "common.cancel": "إلغاء",

  "today.emptyTitle": "لا توجد أدوية بعد",
  "today.emptyBody": "امسح وصفتك الأولى للبدء",
  "today.progress": "تقدّم اليوم",
  "today.allDoneTitle": "أنجزت كل جرعات اليوم! 🎉",
  "today.allDoneBody": "تم أخذ كل الجرعات. أحسنت!",
  "today.oneToGo": "بقيت جرعة واحدة",
  "today.manyToGo": "بقيت {n} جرعات",
  "today.tookIt": "✓ أخذتها",
  "today.skip": "تخطّي",
  "today.taken": "تم أخذها",
  "today.takenAt": "أُخذت في {time}",
  "today.skipped": "تم تخطّيها",
  "today.missed": "فائتة",
  "today.appointment": "موعد في العيادة — يُعطى بواسطة مختصين",
  "today.loadError": "تعذّر تحميل جرعات اليوم.",
  "today.ringLabel": "أُخذ {pct}٪ من جرعات اليوم — {taken} من {total}",
  "today.ringTaken": "أُخذ {taken}/{total}",
  "today.saveError": "تعذّر الحفظ — تحقّق من اتصالك",

  "scan.hint": "ضع الوصفة كاملة داخل الإطار مع إضاءة جيدة.",
  "scan.takePhoto": "التقط صورة",
  "scan.gallery": "اختر من المعرض",
  "scan.retake": "إعادة الالتقاط",
  "scan.usePhoto": "استخدم هذه الصورة",
  "scan.reading": "جارٍ القراءة…",
  "scan.previewAlt": "معاينة صورة وصفتك",
  "scan.uploadError": "تعذّرت قراءة صورتك. حاول مرة أخرى.",

  "processing.title": "جارٍ قراءة وصفتك…",
  "processing.step1": "قراءة المستند",
  "processing.step2": "التعرّف على الأدوية",
  "processing.step3": "التحقق من قاعدة بيانات الأدوية",
  "processing.errorTitle": "حدث خطأ ما",
  "processing.errorFallback": "فقدنا نتيجة المسح. يرجى التقاط الصورة من جديد.",

  "review.title": "إليك ما وجدته — يرجى التحقق",
  "review.warningsTitle": "يرجى التأكد من الصيدلي",
  "review.back": "العودة إلى اليوم",
  "review.comments": "ملاحظات الطبيب",
  "review.photoView": "عرض صورة الوصفة",
  "review.photoUnavailable": "صورة الوصفة غير متوفرة",
  "review.photoAlt": "وصفتك الطبية",
  "review.photoClose": "إغلاق الصورة",
  "badge.verified": "تم التحقق من قاعدة بيانات الأدوية",
  "badge.confirm": "يرجى التأكيد",
  "badge.unreadable": "تعذّرت قراءته بوضوح",
  "badge.clinic": "علاج في العيادة — يُعطى بواسطة مختصين",
  "review.reviewed": "تمت المراجعة",
  "review.unknownMed": "دواء غير معروف",
  "review.youWrote": "كتبت: «{raw}»",
  "review.editName": "تعديل اسم {name}",
  "review.saveName": "حفظ الاسم",
  "review.medNameLabel": "اسم الدواء",
  "review.freqLabel": "كم مرة في اليوم؟",
  "review.whenLabel": "متى؟",
  "review.durationLabel": "لأي مدة؟",
  "review.pharmacistHint": "لست متأكدًا؟ اسأل الصيدلي قبل تحديد الجدول.",
  "review.confirmCard": "هذا صحيح — تأكيد",
  "review.doctorNote": "كتب طبيبك",
  "review.appointment": "تذكير بالموعد",
  "review.date": "التاريخ",
  "review.time": "الوقت",
  "review.reminderSaved": "تم حفظ التذكير",
  "combo.label": "ابحث في قاعدة بيانات الأدوية للتعرّف على هذا الدواء",
  "combo.placeholder": "اكتب اسم الدواء…",
  "combo.noMatches": "لا نتائج — جرّب إملاءً آخر",
  "combo.selected": "تم اختيار: {name}",
  "review.safety":
    "«دواء» ينظّم ما وصفه طبيبك، ولا يقدّم نصيحة طبية أبدًا. تحقّق من الصيدلي.",
  "review.confirmBuild": "تأكيد وإنشاء جدولي",
  "review.toReviewSuffix": " (بقي {n} للمراجعة)",
  "review.needsYou": "يرجى التحقق من هذه ({n})",
  "review.settledCount": "{n} دواء آخر تم التحقق منه — اضغط للعرض",
  "review.building": "جارٍ إنشاء جدولك…",
  "review.successToast": "الجدول جاهز — أُضيفت {n} جرعات إلى اليوم",
  "review.clinicToast": "تم حفظ الموعد — علاجات العيادة تُعطى في العيادة، وليست جرعات يومية",
  "review.cabinetToast": "تم الحفظ — لا تذكيرات حتى تحدد جدولًا",
  "review.loadError": "تعذّر تحميل هذه الوصفة.",
  "review.saveError": "تعذّر حفظ التغيير — حاول مجددًا",
  "review.confirmError": "تعذّر إنشاء جدولك — حاول مرة أخرى",

  "chips.perDay": "{n}× يوميًا",
  "chips.morning": "صباحًا",
  "chips.evening": "مساءً",
  "chips.morningEvening": "صباحًا ومساءً",
  "chips.withMeals": "مع الوجبات",
  "chips.beforeMeals": "قبل الطعام",
  "chips.afterMeals": "بعد الطعام",
  "chips.days": "{n} أيام",
  "chips.ongoing": "مستمر",

  "meds.emptyTitle": "لا توجد أدوية فعّالة",
  "meds.emptyBody": "امسح وصفة وأكّدها لتظهر أدويتك هنا.",
  "meds.loadError": "تعذّر تحميل أدويتك.",
  "meds.pastTitle": "الوصفات السابقة",
  "meds.historyTitle": "السجل",
  "meds.courseDone": "انتهى العلاج",
  "meds.cabinetTitle": "خزانة الأدوية",
  "meds.inCabinet": "في خزانتك — بلا جدول",
  "review.boxQuestion": "هل تتناول هذا الدواء الآن، أم تحفظه لوقت لاحق؟",
  "review.takingNow": "أتناوله — حدد الأوقات",
  "review.toCabinet": "احفظه في خزانتي",
  "review.inCabinet": "حُفظ في خزانتك — لا تذكيرات حتى تحدد جدولًا.",
  "meds.viewPrescription": "عرض الوصفة",
  "meds.notSet": "الجرعات غير محددة",
  "meds.timesDaily": "{n}× يوميًا",
  "meds.clinic": "يُعطى في العيادة",

  "history.emptyTitle": "لا توجد وصفات بعد",
  "history.emptyBody": "ستظهر وصفاتك الممسوحة هنا.",
  "history.loadError": "تعذّر تحميل سجلّك.",
  "history.prescription": "وصفة طبية",
  "history.oneMed": "دواء واحد",
  "history.manyMeds": "{n} أدوية",
  "history.unknownDate": "تاريخ غير معروف",

  "settings.appearance": "المظهر",
  "settings.light": "فاتح",
  "settings.dark": "داكن",
  "settings.language": "اللغة",
  "settings.reminders": "تذكيرات الجرعات",
  "settings.remindersHint": "اختر أين تريد استلام التذكير عند حلول موعد الجرعة.",
  "settings.channelApp": "إشعارات داخل التطبيق",
  "settings.channelWhatsapp": "واتساب",
  "settings.whatsappNumber": "رقم واتساب",
  "settings.whatsappPlaceholder": "+966 5X XXX XXXX",
  "settings.whatsappHint": "ستُرسل التذكيرات إلى هذا الرقم عبر واتساب.",
  "settings.saved": "تم حفظ الإعدادات",
  "settings.saveError": "تعذّر حفظ الإعدادات — حاول مجددًا",
  "settings.testReminder": "أرسل تذكيرًا تجريبيًا",
  "settings.testSent": "تم إرسال التذكير التجريبي ✓",
  "settings.notifBlocked": "الإشعارات محظورة — اسمح بها من إعدادات المتصفح",
  "settings.notifUnsupported": "هذا المتصفح لا يدعم الإشعارات",
  "settings.testBody": "حان موعد بلافيكس 75ملغ — قرص واحد.",
  "settings.about": "حول التطبيق",
  "settings.aboutText":
    "«دواء» يقرأ الوصفات المكتوبة بخط اليد، ويتحقق منها في قاعدة بيانات الأدوية الرسمية، ويتابع التزامك بالجرعات.",
  "settings.open": "فتح الإعدادات",

  "chat.welcome":
    "مرحبًا! أنا مساعد «دواء». اسألني عن أدويتك، أو غيّر جدولك، أو أضف دواءً وصفه طبيبك — مثل «سآخذ أوغمنتين صباحًا ومساءً لمدة ٧ أيام».",
  "chat.placeholder": "اسأل عن أدويتك…",
  "chat.send": "إرسال",
  "chat.disclaimer": "المساعد ينظّم جدولك، ولا يقدّم نصيحة طبية أبدًا.",
  "chat.confirmChange": "تأكيد التغيير",
  "chat.applied": "تم — قمت بالتحديث.",
  "chat.addApplied": "تمت الإضافة ✓ — {n} تذكيرًا على تقويمك. ستجدها في «اليوم».",
  "chat.cancelled": "حسنًا، لن أغيّر شيئًا.",
  "chat.error": "المساعد غير متاح حاليًا — حاول مرة أخرى.",
  "chat.thinking": "المساعد يكتب",
};

const DICTS: Record<Lang, Record<TKey, string>> = { en, ar };

const STORAGE_KEY = "dawa-lang";

function initialLang(): Lang {
  try {
    return localStorage.getItem(STORAGE_KEY) === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

export type Translate = (key: TKey, vars?: Record<string, string | number>) => string;

interface I18nValue {
  lang: Lang;
  dir: "ltr" | "rtl";
  locale: string;
  setLang: (l: Lang) => void;
  t: Translate;
}

const I18nContext = createContext<I18nValue | null>(null);

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within LanguageProvider");
  return ctx;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* private mode — language just won't persist */
    }
  }, []);

  const t = useCallback<Translate>(
    (key, vars) => {
      let s: string = DICTS[lang][key];
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          s = s.replaceAll(`{${k}}`, String(v));
        }
      }
      return s;
    },
    [lang],
  );

  return (
    <I18nContext.Provider
      value={{
        lang,
        dir: lang === "ar" ? "rtl" : "ltr",
        locale: lang === "ar" ? "ar" : "en-US",
        setLang,
        t,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}
