import { redirect } from "next/navigation";
import { neonAuth } from "@/lib/auth/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ExampleGroup } from "@/components/example-group";
import { SiteFooter } from "@/components/site-footer";
import { getTranslations } from "next-intl/server";

const QUESTIONS = ['accounts', 'unequal', 'currencies', 'payments', 'trips'] as const;

export default async function Home() {
  const { session } = await neonAuth();
  if (session) redirect("/groups");

  const t = await getTranslations('home');

  return (
    <main className="flex flex-1 flex-col">
      <section className="relative">
        {/* Tint stops partway down the example so the panel overlaps its edge */}
        <div className="absolute inset-x-0 top-0 bottom-36 bg-primary/8" aria-hidden="true" />
        <div className="relative mx-auto w-full max-w-4xl px-6 pt-12 md:pt-20">
          <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance md:text-5xl">
            {t('hero.headline')}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-pretty md:text-xl md:leading-relaxed">{t('hero.intro')}</p>
          <div className="mt-7 mb-22 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Button asChild size="lg" className="h-11 px-5 text-base">
              <Link href="/auth/sign-up">{t('createGroup')}</Link>
            </Button>
            <Link href="/auth/sign-in" className="font-medium underline underline-offset-4 hover:text-primary">
              {t('hero.haveAccount')}
            </Link>
          </div>
          <ExampleGroup />
        </div>
      </section>

      <section className="mx-auto w-full max-w-4xl px-6 py-14 md:py-24">
        {QUESTIONS.map(key => (
          <div key={key} className="grid gap-x-10 gap-y-1.5 border-t border-border py-5 md:grid-cols-[1fr_1.3fr]">
            <h2 className="text-lg font-semibold tracking-tight text-balance">{t(`questions.${key}.question`)}</h2>
            <p className="leading-relaxed text-pretty">{t(`questions.${key}.answer`)}</p>
          </div>
        ))}
      </section>

      <div className="mt-auto bg-primary/8">
        <section className="mx-auto w-full max-w-4xl px-6 pt-14 pb-10 md:pt-20 md:pb-14">
          <h2 className="mb-7 max-w-lg text-3xl font-semibold tracking-tight text-balance md:text-4xl">{t('ending')}</h2>
          <Button asChild size="lg" className="h-11 px-5 text-base">
            <Link href="/auth/sign-up">{t('createGroup')}</Link>
          </Button>
        </section>
        <SiteFooter />
      </div>
    </main>
  );
}
