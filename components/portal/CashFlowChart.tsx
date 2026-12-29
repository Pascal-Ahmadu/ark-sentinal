import { LineAreaChart } from '@/components/charts/LineAreaChart';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import type { DailyPoint } from '@/lib/domain/ledger';
import { formatShortDay } from '@/lib/utils/format';
import { koboToMillions } from '@/lib/utils/money';

/**
 * Estimated balance, daily inflows and daily outflows over the period, from
 * the deterministic daily series. Labels thin out past two weeks so the axis
 * stays readable.
 */
export function CashFlowChart({ series, title = 'Cash flow trend', description }: { series: DailyPoint[]; title?: string; description?: string }) {
  if (series.length === 0) {
    return (
      <Card>
        <CardHeader title={title} description={description} />
        <CardBody>
          <p className="py-10 text-center text-sm text-neutral-600">No posted transactions yet. Import a notification export to see the trend.</p>
        </CardBody>
      </Card>
    );
  }
  const every = series.length > 16 ? Math.ceil(series.length / 12) : 1;
  const labels = series.map((p, i) => (i % every === 0 || i === series.length - 1 ? formatShortDay(p.date) : ''));
  const millions = (k: number) => Number(koboToMillions(k).toFixed(2));
  return (
    <Card>
      <CardHeader title={title} description={description ?? 'Estimated balance at the end of each day, with the day’s inflows and outflows. ₦ millions.'} />
      <CardBody>
        <LineAreaChart
          title={title}
          labels={labels}
          formatValue={(v) => `₦${v.toFixed(1)}m`}
          series={[
            { label: 'Estimated balance', values: series.map((p) => millions(p.closingBalanceKobo)) },
            { label: 'Inflows', values: series.map((p) => millions(p.inflowsKobo)) },
            { label: 'Outflows', values: series.map((p) => millions(p.outflowsKobo)) },
          ]}
        />
      </CardBody>
    </Card>
  );
}
