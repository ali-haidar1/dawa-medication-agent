import { useEffect, useState } from "react";
import { Sun, Moon, Bell, MessageCircle, Loader2 } from "lucide-react";
import {
  getNotificationSettings,
  saveNotificationSettings,
  type NotificationSettings,
} from "../lib/api";
import { useI18n, type Lang } from "../lib/i18n";
import { useTheme, type Theme } from "../lib/theme";
import { useToast } from "../components/Toast";
import { Logo } from "../components/Logo";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <h2 className="mb-3 text-lg font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; icon?: typeof Sun }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup">
      {options.map((opt) => {
        const Icon = opt.icon;
        const selected = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.value)}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border-2 px-3 text-base font-bold transition-colors ${
              selected
                ? "border-primary bg-primary-soft text-primary-strong"
                : "border-border bg-card text-muted-foreground hover:border-primary"
            }`}
          >
            {Icon && <Icon className="h-5 w-5 shrink-0" aria-hidden />}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function Settings() {
  const { t, lang, setLang } = useI18n();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  const [notif, setNotif] = useState<NotificationSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getNotificationSettings()
      .then((s) => {
        if (!cancelled) setNotif(s);
      })
      .catch(() => {
        if (!cancelled) setNotif({ channel: "app", whatsappNumber: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function persist(next: NotificationSettings) {
    setNotif(next);
    setSaving(true);
    try {
      await saveNotificationSettings(next);
      showToast(t("settings.saved"));
    } catch {
      showToast(t("settings.saveError"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function sendTestReminder() {
    if (!("Notification" in window)) {
      showToast(t("settings.notifUnsupported"), "error");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      new Notification(t("appName"), { body: t("settings.testBody") });
      showToast(t("settings.testSent"));
    } else {
      showToast(t("settings.notifBlocked"), "error");
    }
  }

  return (
    <div className="space-y-4">
      <Section title={t("settings.appearance")}>
        <Segmented<Theme>
          value={theme}
          onChange={setTheme}
          options={[
            { value: "light", label: t("settings.light"), icon: Sun },
            { value: "dark", label: t("settings.dark"), icon: Moon },
          ]}
        />
      </Section>

      <Section title={t("settings.language")}>
        <Segmented<Lang>
          value={lang}
          onChange={setLang}
          options={[
            { value: "en", label: "English" },
            { value: "ar", label: "العربية" },
          ]}
        />
      </Section>

      <Section title={t("settings.reminders")}>
        <p className="mb-3 text-base text-muted-foreground">{t("settings.remindersHint")}</p>
        {notif === null ? (
          <div className="animate-pulse-soft h-24 rounded-2xl bg-primary-soft" />
        ) : (
          <div className="space-y-3">
            <Segmented<NotificationSettings["channel"]>
              value={notif.channel}
              onChange={(channel) => void persist({ ...notif, channel })}
              options={[
                { value: "app", label: t("settings.channelApp"), icon: Bell },
                { value: "whatsapp", label: t("settings.channelWhatsapp"), icon: MessageCircle },
              ]}
            />

            {notif.channel === "whatsapp" ? (
              <div>
                <label className="block text-sm font-bold text-muted-foreground">
                  {t("settings.whatsappNumber")}
                  <input
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    autoComplete="tel"
                    placeholder={t("settings.whatsappPlaceholder")}
                    value={notif.whatsappNumber ?? ""}
                    onChange={(e) => setNotif({ ...notif, whatsappNumber: e.target.value })}
                    onBlur={() => void persist(notif)}
                    className="mt-1.5 min-h-[48px] w-full rounded-2xl border border-border bg-card px-4 text-base font-semibold text-foreground placeholder:font-normal"
                  />
                </label>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {t("settings.whatsappHint")}
                </p>
              </div>
            ) : (
              <button
                type="button"
                data-demo="test-reminder"
                onClick={() => void sendTestReminder()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-primary bg-card text-base font-extrabold text-primary-strong"
              >
                <Bell className="h-5 w-5" aria-hidden />
                {t("settings.testReminder")}
              </button>
            )}

            {saving && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                {t("common.save")}…
              </p>
            )}
          </div>
        )}
      </Section>

      <Section title={t("settings.about")}>
        <div className="flex items-start gap-3">
          <Logo size={48} className="shrink-0" />
          <p className="text-base text-muted-foreground">{t("settings.aboutText")}</p>
        </div>
      </Section>
    </div>
  );
}
