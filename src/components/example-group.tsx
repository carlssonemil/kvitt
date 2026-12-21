import { Bird, HandCoinsIcon } from 'lucide-react'
import { Currency } from '@/components/currency'
import { getCategoryIcon, type ExpenseCategory } from '@/lib/categories'
import { getLocale, getTranslations } from 'next-intl/server'

// A made-up weekend for three people. The balances follow from the expenses:
// everything is split equally except lunch, where Anna only owes 50 kr
// (the home page questions refer to both the lunch and the fuel in euros).
const EXPENSES: {
  title: 'fuel' | 'lunch' | 'groceries' | 'cabin'
  category: ExpenseCategory
  paidBy: string | null // null is the visitor
  amount: number
  currency: string
  convertedAmount?: number
}[] = [
  { title: 'fuel', category: 'fuel', paidBy: 'Björn', amount: 90, currency: '€', convertedAmount: 990 },
  { title: 'lunch', category: 'food', paidBy: 'Björn', amount: 450, currency: 'kr' },
  { title: 'groceries', category: 'groceries', paidBy: null, amount: 600, currency: 'kr' },
  { title: 'cabin', category: 'accommodation', paidBy: 'Anna', amount: 2400, currency: 'kr' },
]

const BALANCES = [
  { from: null, to: 'Anna', amount: 600 },
  { from: null, to: 'Björn', amount: 330 },
  { from: 'Björn', to: 'Anna', amount: 420 },
]

/** Static, non-interactive picture of a group, styled like the real group page. */
export async function ExampleGroup() {
  const [t, tHome, tGroup, tCommon, locale] = await Promise.all([
    getTranslations('home.example'),
    getTranslations('home'),
    getTranslations('group'),
    getTranslations('common'),
    getLocale(),
  ])
  const bold = (chunks: React.ReactNode) => <span className="font-medium">{chunks}</span>
  const youOweTotal = BALANCES.filter(b => b.from === null).reduce((sum, b) => sum + b.amount, 0)

  return (
    <figure
      aria-label={t('label')}
      className="relative grid gap-x-10 gap-y-6 rounded-xl border border-border bg-card p-4 sm:p-6 md:grid-cols-[1.3fr_1fr] md:p-8"
    >
      {/* 4px down: the icon has that much space below its feet */}
      <Bird
        className="absolute right-8 bottom-full size-11 translate-y-1 text-primary"
        strokeWidth={1.6}
        aria-hidden="true"
      />

      <div className="md:col-span-2">
        <p className="text-2xl font-bold">{t('groupName')}</p>
        <p className="mt-2 flex items-center gap-1 text-sm font-medium text-orange-600 dark:text-orange-400">
          <HandCoinsIcon className="size-3.5" aria-hidden="true" />
          {tGroup('youOwe', { amount: `${youOweTotal.toLocaleString(locale)} kr` })}
        </p>
      </div>

      <div>
        <p className="mb-3 text-sm font-medium">{tGroup('tabs.expenses')}</p>
        <ul className="flex flex-col gap-2">
          {EXPENSES.map(({ title, category, paidBy, amount, currency, convertedAmount }) => {
            const Icon = getCategoryIcon(category)
            return (
              <li key={title} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
                <span className="flex size-[38px] shrink-0 items-center justify-center rounded-md bg-primary/10">
                  <Icon className="size-[18px] text-primary" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t(`expenses.${title}`)}</p>
                  <p className="text-xs text-muted-foreground">
                    {tHome('preview.paidBy', { name: paidBy ?? tCommon('you') })}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-sm font-semibold"><Currency amount={amount} currency={currency} /></p>
                  {convertedAmount && (
                    <p className="text-xs text-muted-foreground">
                      ≈ <Currency amount={convertedAmount} currency="kr" />
                    </p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div>
        <p className="mb-3 text-sm font-medium">{tGroup('tabs.balances')}</p>
        <ul className="flex flex-col gap-2">
          {BALANCES.map(({ from, to, amount }) => (
            <li
              key={`${from}-${to}`}
              className={`rounded-lg border p-4 ${from === null ? 'border-primary/30 bg-primary/5' : 'border-border'}`}
            >
              <p className="text-sm">
                {from === null ? t.rich('youOwe', { to, b: bold }) : t.rich('owes', { from, to, b: bold })}
              </p>
              <p className="text-base font-semibold tabular-nums"><Currency amount={amount} currency="kr" /></p>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  )
}
